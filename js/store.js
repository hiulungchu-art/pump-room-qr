/**
 * 資料儲存層（目前存於本機瀏覽器 localStorage，日後可改接 GitHub）
 *
 * 結構：
 * {
 *   activeRoundId: 'round-2026-12',
 *   rounds: [{
 *     id, title, year, createdAt,
 *     entries: { [roomId]: { date, time, inspector, readings[], readingCheck, readingNote, checks[8], qty{eLight,nLight}, remark, submittedAt } },
 *     report: { reportedByOrg, reportedByName, receivedByOrg, receivedByName, reportedBySign, receivedBySign, pageDates: {1:{month,day},...} }
 *   }]
 * }
 */
window.Store = (() => {
  const KEY = 'pumpqr_data_v1';
  const KEY_INSPECTOR = 'pumpqr_inspector';
  const CFG = window.PUMP_ROOM_CONFIG;

  const DEFAULT_REPORT = {
    reportedByOrg: 'RNB Engineering Hong Kong Limited 創基工程',
    reportedByName: 'O HO KWAN',
    receivedByOrg: '香港理工大學職員',
    receivedByName: 'Chu Hiu Lung/OR KA HO',
    reportedBySign: '',
    receivedBySign: '',
    pageDates: {}
  };

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && Array.isArray(d.rounds)) return d;
      }
    } catch (e) { /* ignore */ }
    return { activeRoundId: null, rounds: [] };
  }

  function save(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
  }

  function monthTitle(date = new Date()) {
    return `${date.getFullYear()}年${date.getMonth() + 1}月`;
  }

  function newRound(title, year) {
    const now = new Date();
    return {
      id: 'round-' + Date.now().toString(36),
      title: title || monthTitle(now),
      year: String(year || now.getFullYear()),
      createdAt: now.toISOString(),
      entries: {},
      report: JSON.parse(JSON.stringify(DEFAULT_REPORT))
    };
  }

  function getRound(data, id) {
    return data.rounds.find(r => r.id === id) || null;
  }

  /** 取得目前巡查輪次；若沒有則自動建立本月 */
  function ensureActiveRound(data) {
    let r = getRound(data, data.activeRoundId);
    if (!r) {
      r = data.rounds[0];
      if (!r) {
        r = newRound();
        data.rounds.unshift(r);
      }
      data.activeRoundId = r.id;
      save(data);
    }
    if (!r.report) r.report = JSON.parse(JSON.stringify(DEFAULT_REPORT));
    return r;
  }

  function isIssue(v) {
    return v === 'L' || v === 'R' || v === 'X' || v === 'S';
  }

  function roundStats(round) {
    let done = 0;
    let issues = 0;
    CFG.ALL_ROOMS.forEach(room => {
      const e = round.entries[room.id];
      if (e) {
        done++;
        issues += (e.checks || []).filter(isIssue).length;
      }
    });
    return { done, total: CFG.ALL_ROOMS.length, issues };
  }

  /** 根據每頁房間的提交日期，自動推算報表每頁的月份 / 日期（取最多房間的那天） */
  function derivePageDates(round) {
    const out = {};
    CFG.PAGES.forEach(page => {
      const override = round.report?.pageDates?.[page.pageNo];
      if (override && (override.month || override.day)) {
        out[page.pageNo] = { month: override.month || '', day: override.day || '' };
        return;
      }
      const counts = {};
      page.rooms.forEach(room => {
        const e = round.entries[room.id];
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

  /** 示範資料：將原 PDF（2026年10月28–30日）轉成一輪巡查 */
  function createSampleRound() {
    const sample = CFG.createSampleRecord();
    const r = newRound('2026年10月（原 PDF 示範）', '2026');
    r.id = 'round-sample-2026-10';
    CFG.PAGES.forEach(page => {
      const pd = sample.pageDates[page.pageNo];
      const date = `2026-${String(pd.month).padStart(2, '0')}-${String(pd.day).padStart(2, '0')}`;
      page.rooms.forEach(room => {
        const e = sample.entries[room.id];
        r.entries[room.id] = {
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
    return r;
  }

  /** 匯入：同一輪次按房間合併，較新提交者優先（方便多部手機合併資料） */
  function mergeImport(data, incoming) {
    const list = Array.isArray(incoming) ? incoming : (incoming && incoming.rounds) || [];
    let added = 0;
    let merged = 0;
    list.forEach(inR => {
      if (!inR || !inR.id || !inR.entries) return;
      const exist = getRound(data, inR.id);
      if (!exist) {
        data.rounds.push(inR);
        added++;
        return;
      }
      Object.entries(inR.entries).forEach(([roomId, e]) => {
        const cur = exist.entries[roomId];
        if (!cur || String(e.submittedAt || '') > String(cur.submittedAt || '')) {
          exist.entries[roomId] = e;
        }
      });
      merged++;
    });
    data.rounds.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    save(data);
    return { added, merged };
  }

  function getInspector() {
    return localStorage.getItem(KEY_INSPECTOR) || DEFAULT_REPORT.reportedByName;
  }

  function setInspector(name) {
    localStorage.setItem(KEY_INSPECTOR, name || '');
  }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function nowHHMM() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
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

  function toast(msg) {
    let box = document.getElementById('toastBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'toastBox';
      box.className = 'toast-box';
      document.body.appendChild(box);
    }
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  return {
    load, save, newRound, getRound, ensureActiveRound, roundStats, derivePageDates,
    createSampleRound, mergeImport, getInspector, setInspector, isIssue,
    todayISO, nowHHMM, monthTitle, escapeHtml, download, toast, DEFAULT_REPORT
  };
})();
