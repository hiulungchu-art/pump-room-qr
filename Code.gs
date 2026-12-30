/**
 * PolyU 消防泵房巡查記錄 — Google Apps Script 後端 v2（仿照 ts8-link-manager 架構）
 *
 * 一次部署同時提供兩大功能：
 * 1. 跨裝置共用資料庫（pump-room-db.json）：承辦商手機填表／提交後，管理員電腦免匯入直接看到並審批
 * 2. 已批核 PDF 自動存檔（pump-room-archive.json + PDF 檔案）：批核簽署後自動上傳 PDF 副本至 Google Drive
 *
 * 部署步驟（只需一次）：
 * 1. 前往 https://script.google.com/ 建立新專案，將此檔案完整貼上取代 Code.gs
 * 2. 右上角「部署」→「新增部署」→ 類型選「網頁應用程式」
 *    - 執行身分：「我」（你的 Google 帳戶）
 *    - 誰可以存取：「所有人」（Anyone）
 * 3. 複製部署後產生的 Web App 網址（.../exec），貼到網站「管理員 → 簽名與設定 → Google Drive 與雲端同步設定」
 *    或直接填入 repo 根目錄的 config.js 的 DRIVE_WEBAPP_URL。
 *
 * 安全提醒：
 * - 管理員原始簽名檔不會上傳至雲端資料庫或 GitHub，只保存在管理員本機瀏覽器。
 * - 上傳至 Google Drive 的僅為「已批核並已簽署的 PDF 副本」。
 */

var FOLDER_ID = ''; // 留空會自動建立並重用 DEFAULT_FOLDER_NAME 資料夾；亦可填入現有 Drive 資料夾 ID
var DEFAULT_FOLDER_NAME = 'PolyU 消防泵房巡查記錄';
var UPLOAD_SECRET = 'pump-room-upload-2026';
var DB_FILE_NAME = 'pump-room-db.json';
var ARCHIVE_FILE_NAME = 'pump-room-archive.json';
var MAX_B64 = 12000000; // 約 9 MB 二進位上限
var SHARE_WITH_LINK = true; // true = 知道連結即可檢視（方便承辦商與同事開啟）

function jsonOutput_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateFolder_() {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (FOLDER_ID && FOLDER_ID.trim()) {
      try {
        var fixed = DriveApp.getFolderById(FOLDER_ID.trim());
        if (fixed && !fixed.isTrashed()) return fixed;
      } catch (e) { /* fallback */ }
    }

    var props = PropertiesService.getScriptProperties();
    var savedId = props.getProperty('pump.folderId');
    if (savedId) {
      try {
        var saved = DriveApp.getFolderById(savedId);
        if (saved && !saved.isTrashed()) return saved;
      } catch (e) { /* recreate */ }
    }

    var it = DriveApp.getFoldersByName(DEFAULT_FOLDER_NAME);
    while (it.hasNext()) {
      var existing = it.next();
      if (!existing.isTrashed()) {
        props.setProperty('pump.folderId', existing.getId());
        return existing;
      }
    }

    var created = DriveApp.createFolder(DEFAULT_FOLDER_NAME);
    props.setProperty('pump.folderId', created.getId());
    return created;
  } finally {
    lock.releaseLock();
  }
}

function getOrCreateJsonFile_(folder, fileName, fallbackObj) {
  var it = folder.getFilesByName(fileName);
  while (it.hasNext()) {
    var f = it.next();
    if (!f.isTrashed()) return f;
  }
  var initial = JSON.stringify(fallbackObj, null, 2);
  return folder.createFile(fileName, initial, MimeType.PLAIN_TEXT);
}

function readJsonFile_(folder, fileName, fallbackObj, arrayKey) {
  var file = getOrCreateJsonFile_(folder, fileName, fallbackObj);
  try {
    var txt = file.getBlob().getDataAsString('UTF-8');
    var parsed = JSON.parse(txt || '{}');
    if (!parsed || !Array.isArray(parsed[arrayKey])) {
      return { file: file, data: fallbackObj };
    }
    return { file: file, data: parsed };
  } catch (e) {
    return { file: file, data: fallbackObj };
  }
}

function writeJsonFile_(file, data) {
  data.updatedAt = new Date().toISOString();
  file.setContent(JSON.stringify(data, null, 2));
  return data;
}

function readArchive_(folder) {
  return readJsonFile_(folder, ARCHIVE_FILE_NAME, { items: [], updatedAt: '' }, 'items');
}

function readDb_(folder) {
  return readJsonFile_(folder, DB_FILE_NAME, { projects: [], updatedAt: '' }, 'projects');
}

function sanitizePdfFilename_(raw) {
  var name = String(raw || 'pump-room-report.pdf')
    .replace(/[\\/:*?"<>|\r\n]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  if (!name) name = 'pump-room-report.pdf';
  if (!/\.pdf$/i.test(name)) name += '.pdf';
  if (name.length > 180) {
    name = name.slice(0, 176).trim() + '.pdf';
  }
  return name;
}

function isPdfHeader_(bytes) {
  return bytes && bytes.length >= 5 &&
    bytes[0] === 37 &&
    bytes[1] === 80 &&
    bytes[2] === 68 &&
    bytes[3] === 70 &&
    bytes[4] === 45;
}

function sortArchiveItems_(items) {
  items.sort(function (a, b) {
    var ka = String(a.approvedAt || a.createdDate || a.uploadedAt || '');
    var kb = String(b.approvedAt || b.createdDate || b.uploadedAt || '');
    return kb.localeCompare(ka);
  });
  return items;
}

function sortProjects_(projects) {
  projects.sort(function (a, b) {
    var da = String(a.createdDate || a.createdAt || '');
    var db = String(b.createdDate || b.createdAt || '');
    if (db !== da) return db.localeCompare(da);
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  });
  return projects;
}

function mergeProject_(existing, incoming) {
  if (!existing) return incoming;
  var tEx = String(existing.updatedAt || '');
  var tIn = String(incoming.updatedAt || '');
  var incomingNewer = tIn >= tEx;
  var base = incomingNewer ? JSON.parse(JSON.stringify(incoming)) : JSON.parse(JSON.stringify(existing));
  var other = incomingNewer ? existing : incoming;

  // 逐房合併：每間房取最新 submittedAt
  var entries = {};
  var exEntries = existing.entries || {};
  var inEntries = incoming.entries || {};
  var k;
  for (k in exEntries) {
    if (Object.prototype.hasOwnProperty.call(exEntries, k)) entries[k] = exEntries[k];
  }
  for (k in inEntries) {
    if (Object.prototype.hasOwnProperty.call(inEntries, k)) {
      var cur = entries[k];
      var nxt = inEntries[k];
      if (!cur || String(nxt.submittedAt || '') >= String(cur.submittedAt || '')) {
        entries[k] = nxt;
      }
    }
  }
  base.entries = entries;

  // 若較新的一方未帶 driveFile，保留既有 driveFile（避免手機覆寫已上傳的 PDF 連結）
  if (!base.driveFile && other.driveFile && base.status === 'approved') {
    base.driveFile = other.driveFile;
    if (base.review && !base.review.driveUrl && other.driveFile.url) {
      base.review.driveUrl = other.driveFile.url;
      base.review.driveFileName = other.driveFile.name || '';
    }
  }

  // 保留較長／合併歷程（依 at+action 去重）
  var seen = {};
  var mergedHist = [];
  var allHist = (existing.history || []).concat(incoming.history || []);
  for (var i = 0; i < allHist.length; i++) {
    var h = allHist[i];
    if (!h) continue;
    var sig = String(h.at || '') + '|' + String(h.action || '');
    if (!seen[sig]) {
      seen[sig] = true;
      mergedHist.push(h);
    }
  }
  mergedHist.sort(function (a, b) {
    return String(a.at || '').localeCompare(String(b.at || ''));
  });
  base.history = mergedHist.slice(-100);
  return base;
}

function doGet(e) {
  try {
    var op = (e && e.parameter && e.parameter.op) ? String(e.parameter.op) : 'info';
    var folder = getOrCreateFolder_();
    var folderId = folder.getId();
    var folderUrl = folder.getUrl();

    if (op === 'db') {
      var db = readDb_(folder).data;
      var archDb = readArchive_(folder).data;
      return jsonOutput_({
        ok: true,
        service: 'pump-room-drive',
        version: 2,
        folderId: folderId,
        folderUrl: folderUrl,
        projects: sortProjects_(db.projects || []),
        archive: sortArchiveItems_(archDb.items || []),
        updatedAt: db.updatedAt || ''
      });
    }

    if (op === 'archive') {
      var arch = readArchive_(folder).data;
      return jsonOutput_({
        ok: true,
        service: 'pump-room-drive',
        version: 2,
        folderId: folderId,
        folderUrl: folderUrl,
        items: sortArchiveItems_(arch.items || []),
        updatedAt: arch.updatedAt || ''
      });
    }

    var archInfo = readArchive_(folder).data;
    var dbInfo = readDb_(folder).data;
    return jsonOutput_({
      ok: true,
      service: 'pump-room-drive',
      version: 2,
      ops: ['info', 'db', 'archive', 'saveProject', 'deleteProject', 'uploadApprovedPdf', 'removeArchive'],
      folderId: folderId,
      folderUrl: folderUrl,
      projectCount: (dbInfo.projects || []).length,
      archiveCount: (archInfo.items || []).length,
      updatedAt: dbInfo.updatedAt || archInfo.updatedAt || ''
    });
  } catch (err) {
    return jsonOutput_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var data = JSON.parse(rawBody);

    if (!data || String(data.secret || '') !== UPLOAD_SECRET) {
      return jsonOutput_({ ok: false, error: 'Secret 不正確，請檢查 UPLOAD_SECRET 設定' });
    }

    var op = String(data.op || 'uploadApprovedPdf');
    var folder = getOrCreateFolder_();
    var folderId = folder.getId();
    var folderUrl = folder.getUrl();

    // 1. 儲存／合併單一專案至雲端資料庫
    if (op === 'saveProject') {
      var incoming = data.project;
      if (!incoming || !incoming.id) {
        return jsonOutput_({ ok: false, error: '缺少 project 資料或 id' });
      }
      var lockDb = LockService.getScriptLock();
      lockDb.waitLock(15000);
      try {
        var dbObj = readDb_(folder);
        var pid = String(incoming.id);
        var foundIdx = -1;
        for (var j = 0; j < dbObj.data.projects.length; j++) {
          if (String(dbObj.data.projects[j].id || '') === pid) {
            foundIdx = j;
            break;
          }
        }
        var merged;
        if (foundIdx >= 0) {
          merged = mergeProject_(dbObj.data.projects[foundIdx], incoming);
          dbObj.data.projects[foundIdx] = merged;
        } else {
          merged = incoming;
          dbObj.data.projects.unshift(merged);
        }
        sortProjects_(dbObj.data.projects);
        var savedDb = writeJsonFile_(dbObj.file, dbObj.data);
        return jsonOutput_({
          ok: true,
          service: 'pump-room-drive',
          project: merged,
          projectCount: savedDb.projects.length,
          updatedAt: savedDb.updatedAt
        });
      } finally {
        lockDb.releaseLock();
      }
    }

    // 2. 刪除雲端專案
    if (op === 'deleteProject') {
      var delId = String(data.projectId || '').trim();
      if (!delId) {
        return jsonOutput_({ ok: false, error: '缺少 projectId' });
      }
      var lockDel = LockService.getScriptLock();
      lockDel.waitLock(15000);
      try {
        var dbDel = readDb_(folder);
        var beforeDel = dbDel.data.projects.length;
        dbDel.data.projects = dbDel.data.projects.filter(function (p) { return String(p.id || '') !== delId; });
        var savedDel = writeJsonFile_(dbDel.file, dbDel.data);
        return jsonOutput_({
          ok: true,
          removed: beforeDel - savedDel.projects.length,
          projectCount: savedDel.projects.length,
          updatedAt: savedDel.updatedAt
        });
      } finally {
        lockDel.releaseLock();
      }
    }

    // 3. 僅從存檔索引移除，不刪除雲端硬碟上的 PDF 檔案
    if (op === 'removeArchive') {
      var targetId = String(data.projectId || '').trim();
      if (!targetId) {
        return jsonOutput_({ ok: false, error: '缺少 projectId' });
      }
      var lockRm = LockService.getScriptLock();
      lockRm.waitLock(15000);
      try {
        var r = readArchive_(folder);
        var before = r.data.items.length;
        r.data.items = r.data.items.filter(function (it) { return String(it.projectId || '') !== targetId; });
        var saved = writeJsonFile_(r.file, r.data);
        return jsonOutput_({
          ok: true,
          removed: before - saved.items.length,
          folderId: folderId,
          folderUrl: folderUrl,
          items: sortArchiveItems_(saved.items),
          updatedAt: saved.updatedAt
        });
      } finally {
        lockRm.releaseLock();
      }
    }

    // 4. 上傳已批核簽署的 PDF 並同步更新存檔索引與專案記錄
    var b64 = String(data.base64 || '').replace(/^data:[^,]+,/, '').replace(/\s+/g, '');
    if (!b64) {
      return jsonOutput_({ ok: false, error: '缺少 PDF base64 資料' });
    }
    if (b64.length > MAX_B64) {
      return jsonOutput_({ ok: false, error: 'PDF 檔案超過上限（約 9 MB）' });
    }

    var bytes = Utilities.base64Decode(b64);
    if (!isPdfHeader_(bytes)) {
      return jsonOutput_({ ok: false, error: '上傳內容不是有效的 PDF 檔案（缺少 %PDF- 檔頭）' });
    }

    var filename = sanitizePdfFilename_(data.filename);
    var blob = Utilities.newBlob(bytes, 'application/pdf', filename);
    var file = folder.createFile(blob);

    if (SHARE_WITH_LINK) {
      try {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (shareErr) {
        // 若機構帳戶限制外部公開分享，仍回傳檔案連結讓內部成員使用
      }
    }

    var fileId = file.getId();
    var fileUrl = 'https://drive.google.com/file/d/' + fileId + '/view';
    var nowIso = new Date().toISOString();
    var meta = (data.meta && typeof data.meta === 'object') ? data.meta : {};

    var entry = {
      projectId: String(data.projectId || '').trim(),
      projectName: String(data.projectName || filename.replace(/\.pdf$/i, '')).trim(),
      fileId: fileId,
      url: fileUrl,
      fileName: filename,
      sizeBytes: bytes.length,
      uploadedAt: nowIso,
      createdDate: String(meta.createdDate || ''),
      year: String(meta.year || ''),
      contractorOrg: String(meta.contractorOrg || ''),
      inspector: String(meta.inspector || ''),
      reviewerName: String(meta.reviewerName || ''),
      reviewerOrg: String(meta.reviewerOrg || ''),
      approvedAt: String(meta.approvedAt || nowIso),
      done: typeof meta.done === 'number' ? meta.done : null,
      total: typeof meta.total === 'number' ? meta.total : null,
      issues: typeof meta.issues === 'number' ? meta.issues : null,
      previousFiles: []
    };

    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    var savedArch;
    try {
      var arch = readArchive_(folder);
      var idx = -1;
      if (entry.projectId) {
        for (var i = 0; i < arch.data.items.length; i++) {
          if (String(arch.data.items[i].projectId || '') === entry.projectId) {
            idx = i;
            break;
          }
        }
      }
      if (idx >= 0) {
        var old = arch.data.items[idx];
        var prev = Array.isArray(old.previousFiles) ? old.previousFiles.slice(0, 19) : [];
        if (old.fileId && old.url && old.fileId !== fileId) {
          prev.unshift({
            fileId: old.fileId,
            url: old.url,
            fileName: old.fileName || '',
            uploadedAt: old.uploadedAt || ''
          });
        }
        entry.previousFiles = prev;
        arch.data.items[idx] = entry;
      } else {
        arch.data.items.unshift(entry);
      }
      sortArchiveItems_(arch.data.items);
      savedArch = writeJsonFile_(arch.file, arch.data);

      // 同步回寫至共用資料庫 pump-room-db.json
      if (entry.projectId) {
        var dbUp = readDb_(folder);
        for (var m = 0; m < dbUp.data.projects.length; m++) {
          var proj = dbUp.data.projects[m];
          if (String(proj.id || '') === entry.projectId) {
            proj.driveFile = { id: fileId, url: fileUrl, name: filename, uploadedAt: nowIso };
            if (proj.review && typeof proj.review === 'object') {
              proj.review.driveUrl = fileUrl;
              proj.review.driveFileName = filename;
            }
            proj.updatedAt = nowIso;
            writeJsonFile_(dbUp.file, dbUp.data);
            break;
          }
        }
      }
    } finally {
      lock.releaseLock();
    }

    return jsonOutput_({
      ok: true,
      service: 'pump-room-drive',
      id: fileId,
      url: fileUrl,
      name: filename,
      folderId: folderId,
      folderUrl: folderUrl,
      item: entry,
      archiveCount: savedArch.items.length
    });
  } catch (err) {
    return jsonOutput_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
