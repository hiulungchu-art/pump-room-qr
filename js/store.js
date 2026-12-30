/**
 * 承辦商端資料儲存層（localStorage key: pumpqr_v2）
 * 自動從舊版 pumpqr_data_v1 遷移（不刪除舊資料）
 */
window.Store = (() => {
  const KEY = 'pumpqr_v2';
  const LEGACY_KEY = 'pumpqr_data_v1';
  const KEY_INSPECTOR = 'pumpqr_inspector';
  const CFG = window.PUMP_ROOM_CONFIG;

  const DEFAULT_CONTRACTOR = 'RNB Engineering Hong Kong Limited 創基工程';
  const DEFAULT_INSPECTOR = 'O HO KWAN';
  const DEFAULT_RECV_ORG = '香港理工大學職員';
  const DEFAULT_RECV_NAME = 'Chu Hiu Lung/OR KA HO';

  const DEFAULT_REPORT = {
    reportedByOrg: DEFAULT_CONTRACTOR,
    reportedByName: DEFAULT_INSPECTOR,
    receivedByOrg: DEFAULT_RECV_ORG,
    receivedByName: DEFAULT_RECV_NAME,
    pageDates: {}
  };

  function statusLabel(status) {
    switch (status) {
      case 'draft': return '草稿';
      case 'submitted': return '待審批';
      case 'returned': return '已退回';
      case 'approved': return '已批核';
      case 'pending': return '待審批';
      default: return status || '草稿';
    }
  }

  function statusClass(status) {
    switch (status) {
      case 'submitted':
      case 'pending': return 'status-submitted';
      case 'returned': return 'status-returned';
      case 'approved': return 'status-approved';
      default: return 'status-draft';
    }
  }

  function rand4() {
    return Math.random().toString(36).slice(2, 6).padEnd(4, '0');
  }

  function genId() {
    return 'p-' + Date.now().toString(36) + rand4();
  }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function nowHHMM() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function monthTitle(dateStrOrObj) {
    let y, m;
    if (typeof dateStrOrObj === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStrOrObj)) {
      const parts = dateStrOrObj.split('-');
      y = Number(parts[0]);
      m = Number(parts[1]);
    } else {
      const d = dateStrOrObj instanceof Date ? dateStrOrObj : new Date();
      y = d.getFullYear();
      m = d.getMonth() + 1;
    }
    return `${y}年${m}月 消防泵房巡查`;
  }

  function fmtDateShort(iso) {
    if (!iso) return '';
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return String(iso);
    return `${m[1]}-${m[2]}-${m[3]}`;
  }

  function fmtDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function newProject(opts = {}) {
    const createdDate = opts.createdDate || todayISO();
    const year = String(createdDate.slice(0, 4) || new Date().getFullYear());
    const nowIso = new Date().toISOString();
    const name = (opts.name || '').trim() || monthTitle(createdDate);
    const inspector = (opts.inspector || '').trim() || getInspector();
    const contractorOrg = (opts.contractorOrg || '').trim() || DEFAULT_CONTRACTOR;

    return {
      id: opts.id || genId(),
      name,
      createdDate,
      year,
      contractorOrg,
      inspector,
      status: 'draft',
      entries: {},
      submission: null,
      review: null,
      driveFile: null,
      report: { pageDates: {} },
      submitCount: 0,
      history: [{ at: nowIso, action: '建立專案', by: inspector, note: '' }],
      createdAt: nowIso,
      updatedAt: nowIso
    };
  }

  const LEGACY_ADMIN_KEY = 'pumpqr_admin_v2';
  const LEGACY_ADMIN_MIGRATED_KEY = 'pumpqr_admin_migrated_v3';

  function mapLegacyAdminProject(ap) {
    const status = ap.adminStatus === 'approved'
      ? 'approved'
      : (ap.adminStatus === 'returned' ? 'returned' : 'submitted');
    const review = (status === 'approved' && ap.approval)
      ? {
          status: 'approved',
          at: ap.approval.at || ap.receivedAt || new Date().toISOString(),
          reviewerId: ap.approval.reviewerId || '',
          reviewer: ap.approval.reviewerName || DEFAULT_RECV_NAME,
          reviewerOrg: ap.approval.reviewerOrg || DEFAULT_RECV_ORG,
          note: ap.reviewNote || '',
          driveUrl: ap.driveFile?.url || '',
          driveFileName: ap.driveFile?.name || '',
          comments: {}
        }
      : (status === 'returned'
          ? {
              status: 'returned',
              at: ap.receivedAt || new Date().toISOString(),
              reviewer: '管理員',
              reviewerOrg: DEFAULT_RECV_ORG,
              note: ap.reviewNote || '',
              comments: ap.comments && typeof ap.comments === 'object' ? ap.comments : {}
            }
          : null);
    return {
      id: ap.id,
      name: ap.name || '未命名專案',
      createdDate: ap.createdDate || todayISO(),
      year: ap.year || String((ap.createdDate || todayISO()).slice(0, 4)),
      contractorOrg: ap.contractorOrg || DEFAULT_CONTRACTOR,
      inspector: ap.inspector || '',
      status,
      entries: ap.entries && typeof ap.entries === 'object' ? ap.entries : {},
      submission: ap.submission || null,
      review,
      driveFile: ap.driveFile || null,
      report: ap.report && typeof ap.report === 'object' ? ap.report : { pageDates: {} },
      submitCount: ap.submitCount || 1,
      history: Array.isArray(ap.history) ? ap.history : [],
      createdAt: ap.createdAt || ap.receivedAt || new Date().toISOString(),
      updatedAt: ap.updatedAt || ap.receivedAt || new Date().toISOString()
    };
  }

  function migrateLegacyAdminProjects(data) {
    try {
      if (localStorage.getItem(LEGACY_ADMIN_MIGRATED_KEY) === '1') return false;
      const raw = localStorage.getItem(LEGACY_ADMIN_KEY);
      if (!raw) {
        localStorage.setItem(LEGACY_ADMIN_MIGRATED_KEY, '1');
        return false;
      }
      const parsed = JSON.parse(raw);
      const list = parsed && Array.isArray(parsed.projects) ? parsed.projects : [];
      let changed = false;
      list.forEach(ap => {
        if (!ap || !ap.id) return;
        const exist = getProject(data, ap.id);
        if (!exist) {
          data.projects.push(mapLegacyAdminProject(ap));
          changed = true;
        } else if (!exist.driveFile && ap.driveFile) {
          exist.driveFile = ap.driveFile;
          if (exist.review) {
            exist.review.driveUrl = ap.driveFile.url || exist.review.driveUrl || '';
            exist.review.driveFileName = ap.driveFile.name || exist.review.driveFileName || '';
          }
          changed = true;
        }
      });
      if (changed) {
        data.projects.sort((a, b) =>
          String(b.createdDate || b.createdAt || '').localeCompare(String(a.createdDate || a.createdAt || ''))
          || String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
        );
        save(data);
      }
      localStorage.setItem(LEGACY_ADMIN_MIGRATED_KEY, '1');
      return changed;
    } catch (e) {
      return false;
    }
  }

  function mergeProjectRecord(local, remote) {
    if (!local) return JSON.parse(JSON.stringify(remote));
    if (!remote) return JSON.parse(JSON.stringify(local));
    const tLoc = String(local.updatedAt || '');
    const tRem = String(remote.updatedAt || '');
    const remoteNewer = tRem >= tLoc;
    const base = remoteNewer ? JSON.parse(JSON.stringify(remote)) : JSON.parse(JSON.stringify(local));
    const other = remoteNewer ? local : remote;

    const entries = {};
    const locEntries = local.entries || {};
    const remEntries = remote.entries || {};
    Object.keys(locEntries).forEach(k => { entries[k] = locEntries[k]; });
    Object.keys(remEntries).forEach(k => {
      const cur = entries[k];
      const nxt = remEntries[k];
      if (!cur || String(nxt.submittedAt || '') >= String(cur.submittedAt || '')) {
        entries[k] = nxt;
      }
    });
    base.entries = entries;

    if (!base.driveFile && other.driveFile && base.status === 'approved') {
      base.driveFile = other.driveFile;
      if (base.review && !base.review.driveUrl && other.driveFile.url) {
        base.review.driveUrl = other.driveFile.url;
        base.review.driveFileName = other.driveFile.name || '';
      }
    }

    const seen = {};
    const mergedHist = [];
    [...(local.history || []), ...(remote.history || [])].forEach(h => {
      if (!h) return;
      const sig = String(h.at || '') + '|' + String(h.action || '');
      if (!seen[sig]) {
        seen[sig] = true;
        mergedHist.push(h);
      }
    });
    mergedHist.sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
    base.history = mergedHist.slice(-100);
    return base;
  }

  function mergeRemoteProjects(data, remoteList) {
    if (!data || !Array.isArray(data.projects) || !Array.isArray(remoteList)) {
      return { changed: false, added: 0, updated: 0 };
    }
    let changed = false;
    let added = 0;
    let updated = 0;
    remoteList.forEach(rem => {
      if (!rem || !rem.id) return;
      const idx = data.projects.findIndex(p => String(p.id) === String(rem.id));
      if (idx < 0) {
        data.projects.push(JSON.parse(JSON.stringify(rem)));
        changed = true;
        added++;
      } else {
        const beforeJson = JSON.stringify(data.projects[idx]);
        const merged = mergeProjectRecord(data.projects[idx], rem);
        if (JSON.stringify(merged) !== beforeJson) {
          data.projects[idx] = merged;
          changed = true;
          updated++;
        }
      }
    });
    if (changed) {
      data.projects.sort((a, b) =>
        String(b.createdDate || b.createdAt || '').localeCompare(String(a.createdDate || a.createdAt || ''))
        || String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
      );
      if (!data.activeProjectId && data.projects.length) {
        const editable = data.projects.find(p => p.status === 'draft' || p.status === 'returned');
        data.activeProjectId = (editable || data.projects[0]).id;
      }
      save(data);
    }
    return { changed, added, updated };
  }

  function migrateFromV1() {
    try {
      const raw = localStorage.getItem(LEGACY_KEY);
      if (!raw) return null;
      const v1 = JSON.parse(raw);
      if (!v1 || !Array.isArray(v1.rounds)) return null;

      const projects = v1.rounds.map(r => {
        const createdDate = (r.createdAt && String(r.createdAt).slice(0, 10)) || todayISO();
        const year = String(r.year || createdDate.slice(0, 4));
        const inspector = r.report?.reportedByName || getInspector();
        const contractorOrg = r.report?.reportedByOrg || DEFAULT_CONTRACTOR;
        const nowIso = new Date().toISOString();
        return {
          id: r.id === 'round-sample-2026-10' ? 'p-sample-2026-10' : ('p-' + String(r.id || genId()).replace(/^round-/, '')),
          name: r.title || monthTitle(createdDate),
          createdDate,
          year,
          contractorOrg,
          inspector,
          status: 'draft',
          entries: r.entries && typeof r.entries === 'object' ? r.entries : {},
          submission: null,
          review: null,
          report: {
            pageDates: r.report?.pageDates && typeof r.report.pageDates === 'object' ? r.report.pageDates : {}
          },
          submitCount: 0,
          history: [{ at: r.createdAt || nowIso, action: '從舊版資料遷移', by: inspector, note: '' }],
          createdAt: r.createdAt || nowIso,
          updatedAt: nowIso
        };
      });

      let activeProjectId = null;
      if (v1.activeRoundId) {
        const mapped = v1.activeRoundId === 'round-sample-2026-10'
          ? 'p-sample-2026-10'
          : ('p-' + String(v1.activeRoundId).replace(/^round-/, ''));
        if (projects.some(p => p.id === mapped)) activeProjectId = mapped;
      }
      if (!activeProjectId && projects.length > 0) activeProjectId = projects[0].id;

      const migrated = { activeProjectId, projects };
      save(migrated);
      return migrated;
    } catch (e) {
      return null;
    }
  }

  function load() {
    let data = null;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && Array.isArray(d.projects)) data = d;
      }
    } catch (e) { /* ignore */ }
    if (!data) data = migrateFromV1() || { activeProjectId: null, projects: [] };
    migrateLegacyAdminProjects(data);
    return data;
  }

  function save(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
  }

  function getProject(data, id) {
    if (!data || !id) return null;
    return data.projects.find(p => p.id === id) || null;
  }

  function resolveProject(data, idParam) {
    if (!data || !Array.isArray(data.projects)) return null;
    if (idParam) {
      const byParam = getProject(data, idParam);
      if (byParam) return byParam;
    }
    if (data.activeProjectId) {
      const byActive = getProject(data, data.activeProjectId);
      if (byActive) return byActive;
    }
    const editable = data.projects.find(p => p.status === 'draft' || p.status === 'returned');
    return editable || data.projects[0] || null;
  }

  function setActive(data, id) {
    if (!getProject(data, id)) return;
    data.activeProjectId = id;
    save(data);
  }

  function isIssue(v) {
    return v === 'L' || v === 'R' || v === 'X' || v === 'S';
  }

  function projectStats(p) {
    const entries = (p && p.entries) || {};
    let done = 0;
    let issues = 0;
    const missing = [];
    CFG.ALL_ROOMS.forEach(room => {
      const e = entries[room.id];
      if (e) {
        done++;
        issues += (e.checks || []).filter(isIssue).length;
      } else {
        missing.push(room.id);
      }
    });
    return { done, total: CFG.ALL_ROOMS.length, issues, missing };
  }

  /** 根據每頁房間的檢查日期推算報表各頁月份/日期（可被 p.report.pageDates 覆寫） */
  function derivePageDates(p) {
    const out = {};
    const entries = (p && p.entries) || {};
    CFG.PAGES.forEach(page => {
      const override = p?.report?.pageDates?.[page.pageNo];
      if (override && (override.month || override.day)) {
        out[page.pageNo] = { month: String(override.month || ''), day: String(override.day || '') };
        return;
      }
      const counts = {};
      page.rooms.forEach(room => {
        const e = entries[room.id];
        if (e && e.date) counts[e.date] = (counts[e.date] || 0) + 1;
      });
      const best = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
      if (best) {
        const [, m, d] = best[0].split('-');
        out[page.pageNo] = { month: String(Number(m)), day: String(Number(d)) };
      } else {
        out[page.pageNo] = { month: '', day: '' };
      }
    });
    return out;
  }

  function createSampleProject() {
    const sample = CFG.createSampleRecord();
    const p = newProject({
      id: 'p-sample-2026-10',
      name: '2026年10月 消防泵房巡查（示範）',
      createdDate: '2026-10-28',
      inspector: 'O HO KWAN',
      contractorOrg: DEFAULT_CONTRACTOR
    });
    p.year = '2026';
    p.entries = {};
    CFG.PAGES.forEach(page => {
      const pd = sample.pageDates[page.pageNo];
      const date = `2026-${String(pd.month).padStart(2, '0')}-${String(pd.day).padStart(2, '0')}`;
      page.rooms.forEach(room => {
        const e = sample.entries[room.id];
        p.entries[room.id] = {
          date,
          time: e.time,
          inspector: 'O HO KWAN',
          readings: [...e.readings],
          readingCheck: e.readingCheck,
          readingNote: e.readingNote,
          checks: [...e.checks],
          qty: { ...e.qty },
          remark: e.remark,
          submittedAt: `${date}T${e.time || '00:00'}:00`
        };
      });
    });
    p.report = {
      pageDates: {
        1: { month: '10', day: '28' },
        2: { month: '10', day: '29' },
        3: { month: '10', day: '30' }
      }
    };
    p.history = [{ at: '2026-10-28T09:00:00.000Z', action: '建立示範專案', by: 'O HO KWAN', note: '原 PDF 2026年10月28–30日範本' }];
    p.createdAt = '2026-10-28T09:00:00.000Z';
    p.updatedAt = '2026-10-30T17:15:00.000Z';
    return p;
  }

  function exportForSubmit(p) {
    return {
      id: p.id,
      name: p.name,
      createdDate: p.createdDate,
      year: p.year || String((p.createdDate || todayISO()).slice(0, 4)),
      contractorOrg: p.contractorOrg || DEFAULT_CONTRACTOR,
      inspector: p.inspector || DEFAULT_INSPECTOR,
      entries: JSON.parse(JSON.stringify(p.entries || {})),
      submission: p.submission ? JSON.parse(JSON.stringify(p.submission)) : null,
      report: p.report ? JSON.parse(JSON.stringify(p.report)) : { pageDates: {} },
      submitCount: p.submitCount || 1
    };
  }

  /**
   * 處理管理員傳回的連結 payload（t='return' 或 t='approved'）
   * 回傳 { ok, project, reason }
   */
  function applyAdminMessage(data, payload) {
    if (!payload || (payload.t !== 'return' && payload.t !== 'approved')) {
      return { ok: false, reason: '無法識別的管理員通知格式。' };
    }
    const p = getProject(data, payload.projectId);
    if (!p) {
      return { ok: false, reason: `此裝置找不到這個專案（${payload.projectName || payload.projectId}）。` };
    }
    const at = payload.at || new Date().toISOString();
    if (!Array.isArray(p.history)) p.history = [];

    if (payload.t === 'return') {
      p.status = 'returned';
      p.review = {
        status: 'returned',
        at,
        reviewer: payload.reviewer || '管理員',
        reviewerOrg: payload.reviewerOrg || DEFAULT_RECV_ORG,
        note: payload.note || '',
        comments: payload.comments && typeof payload.comments === 'object' ? payload.comments : {}
      };
      p.history.push({ at, action: '管理員退回修改', by: p.review.reviewer, note: p.review.note });
    } else if (payload.t === 'approved') {
      p.status = 'approved';
      p.review = {
        status: 'approved',
        at,
        reviewer: payload.reviewer || DEFAULT_RECV_NAME,
        reviewerOrg: payload.reviewerOrg || DEFAULT_RECV_ORG,
        note: payload.note || '',
        driveUrl: payload.driveUrl || '',
        driveFileName: payload.driveFileName || '',
        comments: {}
      };
      p.history.push({ at, action: '管理員已批核', by: p.review.reviewer, note: p.review.note });
    }
    p.updatedAt = new Date().toISOString();
    save(data);
    return { ok: true, project: p };
  }

  /** 匯入備份 JSON：按專案 ID 合併，較新的房間記錄優先 */
  function mergeBackup(data, incoming) {
    const list = Array.isArray(incoming)
      ? incoming
      : (incoming && Array.isArray(incoming.projects) ? incoming.projects : []);
    let added = 0;
    let merged = 0;
    list.forEach(inP => {
      if (!inP || !inP.id || !inP.entries) return;
      const exist = getProject(data, inP.id);
      if (!exist) {
        data.projects.push(inP);
        added++;
        return;
      }
      Object.entries(inP.entries).forEach(([roomId, e]) => {
        const cur = exist.entries[roomId];
        if (!cur || String(e.submittedAt || '') > String(cur.submittedAt || '')) {
          exist.entries[roomId] = e;
        }
      });
      exist.updatedAt = new Date().toISOString();
      merged++;
    });
    data.projects.sort((a, b) => String(b.createdDate || b.createdAt).localeCompare(String(a.createdDate || a.createdAt)));
    save(data);
    return { added, merged };
  }

  function getInspector() {
    return localStorage.getItem(KEY_INSPECTOR) || DEFAULT_INSPECTOR;
  }

  function setInspector(name) {
    localStorage.setItem(KEY_INSPECTOR, name || '');
  }

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function download(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function toast(msg, isError) {
    let box = document.getElementById('toastBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'toastBox';
      box.className = 'toast-box';
      document.body.appendChild(box);
    }
    const el = document.createElement('div');
    el.className = 'toast' + (isError ? ' toast-error' : '');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  return {
    DEFAULT_CONTRACTOR, DEFAULT_INSPECTOR, DEFAULT_RECV_ORG, DEFAULT_RECV_NAME, DEFAULT_REPORT,
    load, save, newProject, getProject, resolveProject, setActive,
    projectStats, derivePageDates, createSampleProject, exportForSubmit,
    applyAdminMessage, mergeBackup, mergeProjectRecord, mergeRemoteProjects,
    getInspector, setInspector, isIssue, statusLabel, statusClass,
    todayISO, nowHHMM, monthTitle, fmtDateShort, fmtDateTime,
    escapeHtml, download, toast
  };
})();
