/**
 * 管理員端獨立資料儲存層（localStorage key: pumpqr_admin_v2）
 * 管理員簽名與 PIN 雜湊僅存於管理員自己瀏覽器，絕不放入分享連結或提交 JSON
 */
window.AdminStore = (() => {
  const KEY = 'pumpqr_admin_v2';
  const UNLOCK_KEY = 'pumpqr_admin_unlock_until';
  const UNLOCK_DURATION_MS = 12 * 60 * 60 * 1000; // 12 小時

  function emptyState() {
    return {
      pinHash: '',
      settings: { defaultOrg: '香港理工大學職員' },
      reviewers: [],
      projects: []
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && typeof d === 'object') {
          return {
            pinHash: d.pinHash || '',
            settings: { defaultOrg: '香港理工大學職員', ...(d.settings || {}) },
            reviewers: Array.isArray(d.reviewers) ? d.reviewers : [],
            projects: Array.isArray(d.projects) ? d.projects : []
          };
        }
      }
    } catch (e) { /* ignore */ }
    return emptyState();
  }

  function save(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
  }

  async function hashPin(pin) {
    const input = 'pumpqr:' + String(pin);
    if (window.crypto && window.crypto.subtle) {
      const buf = new TextEncoder().encode(input);
      const digest = await window.crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    // 非安全環境後備簡單 hash
    let h1 = 0xdeadbeef ^ input.length;
    let h2 = 0x41c6ce57 ^ input.length;
    for (let i = 0; i < input.length; i++) {
      const ch = input.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }

  async function setPin(pin) {
    const data = load();
    data.pinHash = await hashPin(pin);
    save(data);
    return data;
  }

  async function checkPin(pin) {
    const data = load();
    if (!data.pinHash) return false;
    const h = await hashPin(pin);
    return h === data.pinHash;
  }

  function isUnlocked() {
    const until = Number(localStorage.getItem(UNLOCK_KEY) || '0');
    return until > Date.now();
  }

  function unlock() {
    localStorage.setItem(UNLOCK_KEY, String(Date.now() + UNLOCK_DURATION_MS));
  }

  function lock() {
    localStorage.removeItem(UNLOCK_KEY);
  }

  function getProject(data, id) {
    return (data.projects || []).find(p => p.id === id) || null;
  }

  /**
   * 匯入承辦商提交的專案（payload = { t:'submit', v:2, project } 或純 project）
   * 回傳 { project, wasApproved, isUpdate }
   */
  function importSubmission(payload) {
    const src = payload && payload.project ? payload.project : payload;
    if (!src || !src.id || !src.entries) {
      throw new Error('提交資料格式不正確');
    }
    const data = load();
    const nowIso = new Date().toISOString();
    const exist = getProject(data, src.id);
    const wasApproved = Boolean(exist && exist.adminStatus === 'approved');
    const submitter = src.submission?.name || src.inspector || '承辦商';

    if (exist) {
      exist.name = src.name || exist.name;
      exist.createdDate = src.createdDate || exist.createdDate;
      exist.year = src.year || exist.year;
      exist.contractorOrg = src.contractorOrg || exist.contractorOrg;
      exist.inspector = src.inspector || exist.inspector;
      exist.entries = JSON.parse(JSON.stringify(src.entries || {}));
      exist.submission = src.submission ? JSON.parse(JSON.stringify(src.submission)) : null;
      exist.report = src.report ? JSON.parse(JSON.stringify(src.report)) : { pageDates: {} };
      exist.submitCount = src.submitCount || (exist.submitCount || 0) + 1;
      exist.adminStatus = 'pending';
      exist.approval = null;
      exist.driveFile = null;
      exist.comments = {};
      exist.reviewNote = '';
      exist.receivedAt = nowIso;
      if (!Array.isArray(exist.history)) exist.history = [];
      exist.history.push({ at: nowIso, action: `收到第 ${exist.submitCount} 次提交`, by: submitter, note: exist.submission?.note || '' });
      save(data);
      return { project: exist, wasApproved, isUpdate: true };
    }

    const proj = {
      id: src.id,
      name: src.name || '未命名專案',
      createdDate: src.createdDate || nowIso.slice(0, 10),
      year: src.year || nowIso.slice(0, 4),
      contractorOrg: src.contractorOrg || 'RNB Engineering Hong Kong Limited 創基工程',
      inspector: src.inspector || '',
      entries: JSON.parse(JSON.stringify(src.entries || {})),
      submission: src.submission ? JSON.parse(JSON.stringify(src.submission)) : null,
      report: src.report ? JSON.parse(JSON.stringify(src.report)) : { pageDates: {} },
      submitCount: src.submitCount || 1,
      adminStatus: 'pending',
      receivedAt: nowIso,
      comments: {},
      reviewNote: '',
      approval: null,
      driveFile: null,
      history: [{ at: nowIso, action: '收到承辦商提交', by: submitter, note: src.submission?.note || '' }]
    };
    data.projects.unshift(proj);
    save(data);
    return { project: proj, wasApproved: false, isUpdate: false };
  }

  function approve(id, reviewerId, note) {
    const data = load();
    const p = getProject(data, id);
    const rv = data.reviewers.find(r => r.id === reviewerId);
    if (!p || !rv) throw new Error('找不到專案或簽署人');
    const nowIso = new Date().toISOString();
    p.adminStatus = 'approved';
    p.reviewNote = note || '';
    p.approval = {
      at: nowIso,
      reviewerId: rv.id,
      reviewerName: rv.name,
      reviewerOrg: rv.org || data.settings.defaultOrg || '香港理工大學職員'
    };
    if (!Array.isArray(p.history)) p.history = [];
    p.history.push({ at: nowIso, action: '批核並簽署', by: rv.name, note: note || '' });
    save(data);
    return p;
  }

  function returnProject(id, note) {
    const data = load();
    const p = getProject(data, id);
    if (!p) throw new Error('找不到專案');
    const nowIso = new Date().toISOString();
    p.adminStatus = 'returned';
    p.reviewNote = note || '';
    p.approval = null;
    if (!Array.isArray(p.history)) p.history = [];
    p.history.push({ at: nowIso, action: '退回修改', by: '管理員', note: note || '' });
    save(data);
    return p;
  }

  function revokeApproval(id) {
    const data = load();
    const p = getProject(data, id);
    if (!p) throw new Error('找不到專案');
    const nowIso = new Date().toISOString();
    p.adminStatus = 'pending';
    p.approval = null;
    if (!Array.isArray(p.history)) p.history = [];
    p.history.push({ at: nowIso, action: '撤銷批核', by: '管理員', note: '' });
    save(data);
    return p;
  }

  function setDriveFile(id, driveFile) {
    const data = load();
    const p = getProject(data, id);
    if (!p) throw new Error('找不到專案');
    const nowIso = new Date().toISOString();
    p.driveFile = {
      id: String(driveFile?.id || ''),
      url: String(driveFile?.url || ''),
      name: String(driveFile?.name || ''),
      uploadedAt: String(driveFile?.uploadedAt || nowIso)
    };
    if (!Array.isArray(p.history)) p.history = [];
    p.history.push({
      at: nowIso,
      action: '已備份 PDF 至 Google Drive',
      by: p.approval?.reviewerName || '管理員',
      note: p.driveFile.name || p.driveFile.url
    });
    save(data);
    return p;
  }

  function clearDriveFile(id) {
    const data = load();
    const p = getProject(data, id);
    if (!p) return null;
    const nowIso = new Date().toISOString();
    p.driveFile = null;
    if (!Array.isArray(p.history)) p.history = [];
    p.history.push({ at: nowIso, action: '已清除 Google Drive 連結記錄', by: '管理員', note: '' });
    save(data);
    return p;
  }

  function addReviewer({ name, org, sign }) {
    const data = load();
    const rv = {
      id: 'rv-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      name: String(name || '').trim(),
      org: String(org || data.settings.defaultOrg || '香港理工大學職員').trim(),
      sign: sign || null
    };
    data.reviewers.push(rv);
    save(data);
    return rv;
  }

  function updateReviewer(id, patch) {
    const data = load();
    const rv = data.reviewers.find(r => r.id === id);
    if (!rv) return null;
    if (patch.name !== undefined) rv.name = String(patch.name).trim();
    if (patch.org !== undefined) rv.org = String(patch.org).trim();
    if (patch.sign !== undefined) rv.sign = patch.sign;
    save(data);
    return rv;
  }

  function deleteReviewer(id) {
    const data = load();
    data.reviewers = data.reviewers.filter(r => r.id !== id);
    save(data);
  }

  function getReviewer(data, id) {
    return (data.reviewers || []).find(r => r.id === id) || null;
  }

  return {
    load, save, setPin, checkPin, isUnlocked, unlock, lock,
    getProject, importSubmission, approve, returnProject, revokeApproval,
    setDriveFile, clearDriveFile,
    addReviewer, updateReviewer, deleteReviewer, getReviewer
  };
})();
