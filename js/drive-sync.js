/**
 * Google Drive 自動存檔與共用索引同步模組（仿照 ts8-link-manager 模式）
 * - 使用 Content-Type: text/plain;charset=utf-8 發送 POST 以避免 CORS preflight
 * - 管理員設定可覆寫 config.js 預設值（僅存於本機 localStorage）
 */
window.DriveSync = (() => {
  const CFG_KEY = 'pumpqr_drive_cfg_v1';
  const CACHE_KEY = 'pumpqr_drive_archive_cache_v1';

  function readLocalCfg() {
    try {
      const raw = localStorage.getItem(CFG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (e) { /* ignore */ }
    return null;
  }

  function getConfig() {
    const pub = (window.PUMP_CONFIG && typeof window.PUMP_CONFIG === 'object') ? window.PUMP_CONFIG : {};
    const local = readLocalCfg();
    const localUrl = local && local.url ? String(local.url).trim() : '';
    const pubUrl = pub.DRIVE_WEBAPP_URL ? String(pub.DRIVE_WEBAPP_URL).trim() : '';

    if (localUrl) {
      return {
        url: localUrl,
        secret: String((local.secret !== undefined && local.secret !== '') ? local.secret : (pub.DRIVE_SECRET || 'pump-room-upload-2026')).trim(),
        folderUrl: String(local.folderUrl || pub.DRIVE_FOLDER_URL || '').trim(),
        source: 'local'
      };
    }
    if (pubUrl) {
      return {
        url: pubUrl,
        secret: String(pub.DRIVE_SECRET || 'pump-room-upload-2026').trim(),
        folderUrl: String(pub.DRIVE_FOLDER_URL || '').trim(),
        source: 'config'
      };
    }
    return {
      url: '',
      secret: String((local && local.secret) || pub.DRIVE_SECRET || 'pump-room-upload-2026').trim(),
      folderUrl: String((local && local.folderUrl) || pub.DRIVE_FOLDER_URL || '').trim(),
      source: 'none'
    };
  }

  function saveLocalConfig({ url, secret, folderUrl }) {
    localStorage.setItem(CFG_KEY, JSON.stringify({
      url: String(url || '').trim(),
      secret: String(secret || '').trim(),
      folderUrl: String(folderUrl || '').trim()
    }));
    return getConfig();
  }

  function clearLocalConfig() {
    localStorage.removeItem(CFG_KEY);
    return getConfig();
  }

  function isConfigured() {
    return Boolean(getConfig().url);
  }

  /**
   * 驗證並正規化 Google Drive PDF 連結（回傳標準 /file/d/<id>/view；無效回傳空字串）
   */
  function validateDriveUrl(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    let id = '';
    const m1 = s.match(/https?:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})/i);
    if (m1) id = m1[1];
    if (!id) {
      const m2 = s.match(/https?:\/\/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([A-Za-z0-9_-]{10,})/i);
      if (m2) id = m2[1];
    }
    if (!id) {
      const m3 = s.match(/https?:\/\/docs\.google\.com\/(?:document|spreadsheets|presentation|viewer)\/d\/([A-Za-z0-9_-]{10,})/i);
      if (m3) return s;
    }
    if (!id) return '';
    return `https://drive.google.com/file/d/${id}/view`;
  }

  function getCachedArchive() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && Array.isArray(d.items)) {
          return {
            items: d.items,
            folderUrl: d.folderUrl || '',
            folderId: d.folderId || '',
            updatedAt: d.updatedAt || '',
            fetchedAt: d.fetchedAt || '',
            mode: d.mode || 'pump-room'
          };
        }
      }
    } catch (e) { /* ignore */ }
    return { items: [], folderUrl: '', folderId: '', updatedAt: '', fetchedAt: '', mode: '' };
  }

  function writeArchiveCache(obj) {
    const payload = {
      items: Array.isArray(obj.items) ? obj.items : [],
      folderUrl: obj.folderUrl || '',
      folderId: obj.folderId || '',
      updatedAt: obj.updatedAt || '',
      fetchedAt: obj.fetchedAt || new Date().toISOString(),
      mode: obj.mode || 'pump-room'
    };
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
    } catch (e) { /* ignore */ }
    return payload;
  }

  function upsertCacheItem(item, folderUrl) {
    if (!item || !item.url) return getCachedArchive();
    const cur = getCachedArchive();
    const items = [...cur.items];
    const idx = item.projectId
      ? items.findIndex(x => String(x.projectId || '') === String(item.projectId))
      : -1;
    if (idx >= 0) items[idx] = { ...items[idx], ...item };
    else items.unshift(item);
    items.sort((a, b) =>
      String(b.approvedAt || b.createdDate || b.uploadedAt || '')
        .localeCompare(String(a.approvedAt || a.createdDate || a.uploadedAt || ''))
    );
    return writeArchiveCache({
      items,
      folderUrl: folderUrl || cur.folderUrl || '',
      folderId: cur.folderId || '',
      updatedAt: new Date().toISOString(),
      fetchedAt: new Date().toISOString(),
      mode: cur.mode || 'pump-room'
    });
  }

  function appendQuery(baseUrl, query) {
    return baseUrl + (baseUrl.includes('?') ? '&' : '?') + query;
  }

  async function parseJsonSafe(res) {
    const txt = await res.text();
    try {
      return JSON.parse(txt);
    } catch (e) {
      throw new Error(`伺服器回傳非 JSON 內容（HTTP ${res.status}）`);
    }
  }

  function friendlyFetchError(err, fallback) {
    const msg = err && err.message ? String(err.message) : '';
    if (!msg || /failed to fetch|networkerror|load failed/i.test(msg)) {
      return fallback || '無法連線至 Google Drive 存檔服務（請檢查網路或 Apps Script 網址與權限）';
    }
    return msg;
  }

  async function checkInfo(override) {
    const cfg = override && override.url ? override : getConfig();
    if (!cfg.url) {
      return { ok: false, mode: 'none', error: '尚未設定 Apps Script Web App 網址' };
    }
    try {
      const res = await fetch(appendQuery(cfg.url, 'op=info'), {
        method: 'GET',
        redirect: 'follow',
        cache: 'no-store'
      });
      const json = await parseJsonSafe(res);
      if (!json || !json.ok) {
        return { ok: false, mode: 'unknown', error: json?.error || `連線失敗（HTTP ${res.status}）` };
      }
      if (json.service === 'pump-room-drive') {
        if (json.folderUrl && (!override || !override.url)) {
          const cur = getCachedArchive();
          writeArchiveCache({ ...cur, folderUrl: json.folderUrl, folderId: json.folderId || cur.folderId, mode: 'pump-room' });
        }
        return {
          ok: true,
          mode: 'pump-room',
          folderId: json.folderId || '',
          folderUrl: json.folderUrl || '',
          archiveCount: Number(json.archiveCount || 0),
          raw: json
        };
      }
      if (json.service === 'TS8 sync' || Array.isArray(json.ops)) {
        return {
          ok: true,
          mode: 'ts8-legacy',
          folderId: '',
          folderUrl: '',
          archiveCount: 0,
          raw: json
        };
      }
      return { ok: true, mode: 'unknown', folderId: json.folderId || '', folderUrl: json.folderUrl || '', raw: json };
    } catch (err) {
      return { ok: false, mode: 'error', error: friendlyFetchError(err, '無法連線至 Apps Script Web App（請檢查網址與「誰可以存取：所有人」設定）') };
    }
  }

  async function fetchArchive() {
    const cfg = getConfig();
    if (!cfg.url) {
      return { ok: false, mode: 'none', items: getCachedArchive().items, folderUrl: cfg.folderUrl || '' };
    }
    try {
      const res = await fetch(appendQuery(cfg.url, 'op=archive'), {
        method: 'GET',
        redirect: 'follow',
        cache: 'no-store'
      });
      const json = await parseJsonSafe(res);
      if (!json || !json.ok) {
        return {
          ok: false,
          mode: 'error',
          error: json?.error || '無法讀取 Drive 存檔清單',
          items: getCachedArchive().items,
          folderUrl: cfg.folderUrl || getCachedArchive().folderUrl
        };
      }
      if (json.service === 'TS8 sync' || !Array.isArray(json.items)) {
        return {
          ok: false,
          mode: 'ts8-legacy',
          error: '此網址為舊版 TS8 端點，不支援共用存檔清單（?op=archive）；請部署 pump-room-qr 的 Code.gs。',
          items: getCachedArchive().items,
          folderUrl: cfg.folderUrl || getCachedArchive().folderUrl
        };
      }
      const cached = writeArchiveCache({
        items: json.items,
        folderUrl: json.folderUrl || cfg.folderUrl || '',
        folderId: json.folderId || '',
        updatedAt: json.updatedAt || '',
        fetchedAt: new Date().toISOString(),
        mode: 'pump-room'
      });
      return { ok: true, mode: 'pump-room', ...cached };
    } catch (err) {
      return {
        ok: false,
        mode: 'error',
        error: friendlyFetchError(err, '暫時無法同步 Google Drive 存檔清單，目前顯示本機快取。'),
        items: getCachedArchive().items,
        folderUrl: cfg.folderUrl || getCachedArchive().folderUrl
      };
    }
  }

  async function uploadApprovedPdf({ project, base64, filename }) {
    const cfg = getConfig();
    if (!cfg.url) {
      throw new Error('尚未設定 Google Drive Web App 網址，請先前往「簽名與設定」。');
    }
    const S = window.Store;
    const st = S.projectStats(project);
    const bodyObj = {
      secret: cfg.secret,
      op: 'uploadApprovedPdf',
      projectId: project.id,
      projectName: project.name,
      filename: filename || 'pump-room-report.pdf',
      mimeType: 'application/pdf',
      base64: String(base64 || '').replace(/^data:[^,]+,/, ''),
      meta: {
        createdDate: project.createdDate || '',
        year: project.year || '',
        contractorOrg: project.contractorOrg || '',
        inspector: project.submission?.name || project.inspector || '',
        reviewerName: project.review?.reviewer || project.approval?.reviewerName || '',
        reviewerOrg: project.review?.reviewerOrg || project.approval?.reviewerOrg || '',
        approvedAt: project.review?.at || project.approval?.at || new Date().toISOString(),
        done: st.done,
        total: st.total,
        issues: st.issues
      }
    };

    const res = await fetch(cfg.url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(bodyObj)
    });
    const json = await parseJsonSafe(res);
    if (!json || !json.ok) {
      throw new Error(json?.error || `上傳失敗（HTTP ${res.status}）`);
    }

    const fileId = json.id || '';
    const fileUrl = json.url || (fileId ? `https://drive.google.com/file/d/${fileId}/view` : '');
    const fileName = json.name || filename || 'pump-room-report.pdf';
    const folderUrl = json.folderUrl || cfg.folderUrl || '';

    const item = json.item || {
      projectId: project.id,
      projectName: project.name,
      fileId,
      url: fileUrl,
      fileName,
      uploadedAt: new Date().toISOString(),
      createdDate: project.createdDate || '',
      reviewerName: project.review?.reviewer || project.approval?.reviewerName || '',
      approvedAt: project.review?.at || project.approval?.at || new Date().toISOString(),
      done: st.done,
      total: st.total,
      issues: st.issues
    };
    upsertCacheItem(item, folderUrl);

    return {
      ok: true,
      id: fileId,
      url: fileUrl,
      name: fileName,
      folderUrl,
      item
    };
  }

  async function removeFromArchive(projectId) {
    const cfg = getConfig();
    if (!cfg.url) throw new Error('尚未設定 Google Drive Web App 網址');
    const res = await fetch(cfg.url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        secret: cfg.secret,
        op: 'removeArchive',
        projectId: String(projectId || '').trim()
      })
    });
    const json = await parseJsonSafe(res);
    if (!json || !json.ok) {
      throw new Error(json?.error || '移除存檔索引失敗');
    }
    const cur = getCachedArchive();
    writeArchiveCache({
      ...cur,
      items: Array.isArray(json.items) ? json.items : cur.items.filter(x => x.projectId !== projectId),
      folderUrl: json.folderUrl || cur.folderUrl,
      updatedAt: json.updatedAt || new Date().toISOString(),
      fetchedAt: new Date().toISOString()
    });
    return json;
  }

  function findByProjectId(projectId) {
    if (!projectId) return null;
    const cached = getCachedArchive();
    return (cached.items || []).find(x => String(x.projectId || '') === String(projectId)) || null;
  }

  async function pullProjects() {
    const cfg = getConfig();
    if (!cfg.url) {
      return { ok: false, mode: 'none', changed: false, projects: window.Store.load().projects, archive: getCachedArchive().items, folderUrl: cfg.folderUrl || '' };
    }
    try {
      const res = await fetch(appendQuery(cfg.url, 'op=db'), {
        method: 'GET',
        redirect: 'follow',
        cache: 'no-store'
      });
      const json = await parseJsonSafe(res);
      if (!json || !json.ok) {
        return {
          ok: false,
          mode: 'error',
          changed: false,
          error: json?.error || '無法同步雲端專案資料',
          projects: window.Store.load().projects,
          archive: getCachedArchive().items,
          folderUrl: cfg.folderUrl || getCachedArchive().folderUrl
        };
      }
      if (json.service === 'TS8 sync' || !Array.isArray(json.projects)) {
        // 舊版 Code.gs v1 或 TS8 端點：退回讀取 archive
        const arch = await fetchArchive();
        return {
          ok: false,
          mode: json.service === 'TS8 sync' ? 'ts8-legacy' : 'v1-archive-only',
          changed: false,
          error: '目前的 Apps Script 為舊版，尚未支援跨裝置即時同步（?op=db）；請更新貼上最新 Code.gs 並重新部署。',
          projects: window.Store.load().projects,
          archive: arch.items || [],
          folderUrl: arch.folderUrl || cfg.folderUrl || ''
        };
      }

      const data = window.Store.load();
      const mergeRes = window.Store.mergeRemoteProjects(data, json.projects);
      const cached = writeArchiveCache({
        items: Array.isArray(json.archive) ? json.archive : getCachedArchive().items,
        folderUrl: json.folderUrl || cfg.folderUrl || '',
        folderId: json.folderId || '',
        updatedAt: json.updatedAt || '',
        fetchedAt: new Date().toISOString(),
        mode: 'pump-room'
      });
      return {
        ok: true,
        mode: 'pump-room',
        changed: mergeRes.changed,
        projects: window.Store.load().projects,
        archive: cached.items,
        folderUrl: cached.folderUrl,
        updatedAt: cached.updatedAt
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'error',
        changed: false,
        error: friendlyFetchError(err, '暫時無法連線雲端同步，目前顯示本機資料。'),
        projects: window.Store.load().projects,
        archive: getCachedArchive().items,
        folderUrl: cfg.folderUrl || getCachedArchive().folderUrl
      };
    }
  }

  async function pushProject(project) {
    const cfg = getConfig();
    if (!cfg.url || !project || !project.id) {
      return { ok: false, skipped: true };
    }
    try {
      const res = await fetch(cfg.url, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          secret: cfg.secret,
          op: 'saveProject',
          project
        })
      });
      const json = await parseJsonSafe(res);
      if (!json || !json.ok) {
        return { ok: false, error: json?.error || '雲端儲存失敗' };
      }
      return { ok: true, project: json.project, updatedAt: json.updatedAt };
    } catch (err) {
      return { ok: false, error: friendlyFetchError(err, '雲端同步失敗（本機已儲存）') };
    }
  }

  async function deleteRemoteProject(projectId) {
    const cfg = getConfig();
    if (!cfg.url || !projectId) return { ok: false, skipped: true };
    try {
      const res = await fetch(cfg.url, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          secret: cfg.secret,
          op: 'deleteProject',
          projectId: String(projectId)
        })
      });
      const json = await parseJsonSafe(res);
      return { ok: Boolean(json && json.ok), error: json?.error || '' };
    } catch (err) {
      return { ok: false, error: friendlyFetchError(err, '雲端刪除失敗') };
    }
  }

  return {
    getConfig,
    saveLocalConfig,
    clearLocalConfig,
    isConfigured,
    validateDriveUrl,
    checkInfo,
    getCachedArchive,
    fetchArchive,
    pullProjects,
    pushProject,
    deleteRemoteProject,
    uploadApprovedPdf,
    removeFromArchive,
    findByProjectId
  };
})();
