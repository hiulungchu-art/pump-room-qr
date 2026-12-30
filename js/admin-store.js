/**
 * 管理員端儲存層：
 * - 專案資料已統一存放於 window.Store（pumpqr_v2），承辦商提交後免匯入直接出現在管理員審批中心
 * - pumpqr_admin_v2 僅保留管理員本機的授權簽署人與簽名（絕不放進分享連結或上傳雲端）
 */
window.AdminStore = (() => {
  const KEY = 'pumpqr_admin_v2';

  function emptyState() {
    return {
      settings: { defaultOrg: '香港理工大學職員' },
      reviewers: []
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && typeof d === 'object') {
          return {
            settings: { defaultOrg: '香港理工大學職員', ...(d.settings || {}) },
            reviewers: Array.isArray(d.reviewers) ? d.reviewers : []
          };
        }
      }
    } catch (e) { /* ignore */ }
    return emptyState();
  }

  function save(data) {
    localStorage.setItem(KEY, JSON.stringify({
      settings: data.settings || { defaultOrg: '香港理工大學職員' },
      reviewers: Array.isArray(data.reviewers) ? data.reviewers : []
    }));
  }

  // 管理員界面已公開免密碼，保留介面相容性
  function isUnlocked() { return true; }
  function unlock() {}
  function lock() {}

  function S() { return window.Store; }

  function listProjects() {
    return [...(S().load().projects || [])];
  }

  function getProject(dataOrId, maybeId) {
    const id = maybeId !== undefined ? maybeId : dataOrId;
    return S().getProject(S().load(), id);
  }

  /** 相容舊版 #p= 提交連結：直接合併寫入統一 Store */
  function importSubmission(payload) {
    const src = payload && payload.project ? payload.project : payload;
    if (!src || !src.id || !src.entries) {
      throw new Error('提交資料格式不正確');
    }
    const store = S();
    const data = store.load();
    const nowIso = new Date().toISOString();
    const exist = store.getProject(data, src.id);
    const submitter = src.submission?.name || src.inspector || '承辦商';

    if (exist) {
      exist.name = src.name || exist.name;
      exist.createdDate = src.createdDate || exist.createdDate;
      exist.year = src.year || exist.year;
      exist.contractorOrg = src.contractorOrg || exist.contractorOrg;
      exist.inspector = src.inspector || exist.inspector;
      exist.entries = JSON.parse(JSON.stringify(src.entries || {}));
      exist.submission = src.submission ? JSON.parse(JSON.stringify(src.submission)) : exist.submission;
      exist.report = src.report ? JSON.parse(JSON.stringify(src.report)) : (exist.report || { pageDates: {} });
      exist.submitCount = src.submitCount || (exist.submitCount || 0) + 1;
      exist.status = 'submitted';
      exist.review = null;
      exist.driveFile = null;
      exist.updatedAt = nowIso;
      if (!Array.isArray(exist.history)) exist.history = [];
      exist.history.push({ at: nowIso, action: `收到第 ${exist.submitCount} 次提交`, by: submitter, note: exist.submission?.note || '' });
      store.save(data);
      return { project: exist, isUpdate: true };
    }

    const proj = {
      id: src.id,
      name: src.name || '未命名專案',
      createdDate: src.createdDate || nowIso.slice(0, 10),
      year: src.year || nowIso.slice(0, 4),
      contractorOrg: src.contractorOrg || store.DEFAULT_CONTRACTOR,
      inspector: src.inspector || '',
      status: 'submitted',
      entries: JSON.parse(JSON.stringify(src.entries || {})),
      submission: src.submission ? JSON.parse(JSON.stringify(src.submission)) : null,
      review: null,
      driveFile: null,
      report: src.report ? JSON.parse(JSON.stringify(src.report)) : { pageDates: {} },
      submitCount: src.submitCount || 1,
      history: [{ at: nowIso, action: '收到承辦商提交', by: submitter, note: src.submission?.note || '' }],
      createdAt: src.createdAt || nowIso,
      updatedAt: nowIso
    };
    data.projects.unshift(proj);
    store.save(data);
    return { project: proj, isUpdate: false };
  }

  function approve(id, reviewerId, note) {
    const store = S();
    const data = store.load();
    const adminData = load();
    const p = store.getProject(data, id);
    const rv = adminData.reviewers.find(r => r.id === reviewerId);
    if (!p || !rv) throw new Error('找不到專案或簽署人');
    const nowIso = new Date().toISOString();
    p.status = 'approved';
    p.review = {
      status: 'approved',
      at: nowIso,
      reviewerId: rv.id,
      reviewer: rv.name,
      reviewerOrg: rv.org || adminData.settings.defaultOrg || store.DEFAULT_RECV_ORG,
      note: note || '',
      driveUrl: p.driveFile?.url || '',
      driveFileName: p.driveFile?.name || '',
      comments: {}
    };
    p.updatedAt = nowIso;
    if (!Array.isArray(p.history)) p.history = [];
    p.history.push({ at: nowIso, action: '批核並簽署', by: rv.name, note: note || '' });
    store.save(data);
    return p;
  }

  function returnProject(id, note, comments) {
    const store = S();
    const data = store.load();
    const p = store.getProject(data, id);
    if (!p) throw new Error('找不到專案');
    const nowIso = new Date().toISOString();
    p.status = 'returned';
    p.review = {
      status: 'returned',
      at: nowIso,
      reviewer: '管理員',
      reviewerOrg: load().settings.defaultOrg || store.DEFAULT_RECV_ORG,
      note: note || '',
      comments: comments && typeof comments === 'object' ? comments : (p.review?.comments || {})
    };
    p.updatedAt = nowIso;
    if (!Array.isArray(p.history)) p.history = [];
    p.history.push({ at: nowIso, action: '退回修改', by: '管理員', note: note || '' });
    store.save(data);
    return p;
  }

  function revokeApproval(id) {
    const store = S();
    const data = store.load();
    const p = store.getProject(data, id);
    if (!p) throw new Error('找不到專案');
    const nowIso = new Date().toISOString();
    p.status = 'submitted';
    p.review = null;
    p.updatedAt = nowIso;
    if (!Array.isArray(p.history)) p.history = [];
    p.history.push({ at: nowIso, action: '撤銷批核', by: '管理員', note: '' });
    store.save(data);
    return p;
  }

  function setDriveFile(id, driveFile) {
    const store = S();
    const data = store.load();
    const p = store.getProject(data, id);
    if (!p) throw new Error('找不到專案');
    const nowIso = new Date().toISOString();
    p.driveFile = {
      id: String(driveFile?.id || ''),
      url: String(driveFile?.url || ''),
      name: String(driveFile?.name || ''),
      uploadedAt: String(driveFile?.uploadedAt || nowIso)
    };
    if (p.review && typeof p.review === 'object') {
      p.review.driveUrl = p.driveFile.url;
      p.review.driveFileName = p.driveFile.name;
    }
    p.updatedAt = nowIso;
    if (!Array.isArray(p.history)) p.history = [];
    p.history.push({
      at: nowIso,
      action: '已備份 PDF 至 Google Drive',
      by: p.review?.reviewer || '管理員',
      note: p.driveFile.name || p.driveFile.url
    });
    store.save(data);
    return p;
  }

  function clearDriveFile(id) {
    const store = S();
    const data = store.load();
    const p = store.getProject(data, id);
    if (!p) return null;
    const nowIso = new Date().toISOString();
    p.driveFile = null;
    if (p.review && typeof p.review === 'object') {
      p.review.driveUrl = '';
      p.review.driveFileName = '';
    }
    p.updatedAt = nowIso;
    if (!Array.isArray(p.history)) p.history = [];
    p.history.push({ at: nowIso, action: '已清除 Google Drive 連結記錄', by: '管理員', note: '' });
    store.save(data);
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

  function getReviewer(dataOrId, maybeId) {
    const data = maybeId !== undefined ? dataOrId : load();
    const id = maybeId !== undefined ? maybeId : dataOrId;
    if (!id) return null;
    return (data.reviewers || []).find(r => r.id === id) || null;
  }

  return {
    load, save, isUnlocked, unlock, lock,
    listProjects, getProject, importSubmission,
    approve, returnProject, revokeApproval,
    setDriveFile, clearDriveFile,
    addReviewer, updateReviewer, deleteReviewer, getReviewer
  };
})();
