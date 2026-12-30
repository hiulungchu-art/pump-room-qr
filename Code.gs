/**
 * PolyU 消防泵房巡查記錄 — Google Apps Script 後端（仿照 ts8-link-manager 架構）
 *
 * 部署步驟（只需一次）：
 * 1. 前往 https://script.google.com/ 建立新專案，將此檔案完整貼上取代 Code.gs
 * 2. 右上角「部署」→「新增部署」→ 類型選「網頁應用程式」
 *    - 執行身分：「我」（你的 Google 帳戶）
 *    - 誰可以存取：「所有人」（Anyone）
 * 3. 複製部署後產生的 Web App 網址（.../exec），貼到網站「管理員 → 簽名與設定 → Google Drive 自動存檔設定」
 *    或直接填入 repo 根目錄的 config.js 的 DRIVE_WEBAPP_URL。
 *
 * 安全提醒：
 * - 上傳的僅為「已批核並已簽署的 PDF 副本」，管理員原始簽名檔不會離開本機瀏覽器。
 * - 如要更嚴格存取控管，請同時修改此處 UPLOAD_SECRET 與 config.js / 管理員設定頁中的 Secret。
 */

var FOLDER_ID = ''; // 留空會自動建立並重用 DEFAULT_FOLDER_NAME 資料夾；亦可填入現有 Drive 資料夾 ID
var DEFAULT_FOLDER_NAME = 'PolyU 消防泵房巡查記錄';
var UPLOAD_SECRET = 'pump-room-upload-2026';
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
    // 1. 優先使用寫死的 FOLDER_ID
    if (FOLDER_ID && FOLDER_ID.trim()) {
      try {
        var fixed = DriveApp.getFolderById(FOLDER_ID.trim());
        if (fixed && !fixed.isTrashed()) return fixed;
      } catch (e) { /* fallback */ }
    }

    // 2. 次優先使用 PropertiesService 已記錄的資料夾 ID
    var props = PropertiesService.getScriptProperties();
    var savedId = props.getProperty('pump.folderId');
    if (savedId) {
      try {
        var saved = DriveApp.getFolderById(savedId);
        if (saved && !saved.isTrashed()) return saved;
      } catch (e) { /* recreate */ }
    }

    // 3. 在雲端硬碟根目錄搜尋同名資料夾
    var it = DriveApp.getFoldersByName(DEFAULT_FOLDER_NAME);
    while (it.hasNext()) {
      var existing = it.next();
      if (!existing.isTrashed()) {
        props.setProperty('pump.folderId', existing.getId());
        return existing;
      }
    }

    // 4. 自動建立新資料夾
    var created = DriveApp.createFolder(DEFAULT_FOLDER_NAME);
    props.setProperty('pump.folderId', created.getId());
    return created;
  } finally {
    lock.releaseLock();
  }
}

function getOrCreateArchiveFile_(folder) {
  var it = folder.getFilesByName(ARCHIVE_FILE_NAME);
  while (it.hasNext()) {
    var f = it.next();
    if (!f.isTrashed()) return f;
  }
  var initial = JSON.stringify({ items: [], updatedAt: '' }, null, 2);
  return folder.createFile(ARCHIVE_FILE_NAME, initial, MimeType.PLAIN_TEXT);
}

function readArchive_(folder) {
  var file = getOrCreateArchiveFile_(folder);
  try {
    var txt = file.getBlob().getDataAsString('UTF-8');
    var parsed = JSON.parse(txt || '{}');
    if (!parsed || !Array.isArray(parsed.items)) {
      return { file: file, data: { items: [], updatedAt: '' } };
    }
    return { file: file, data: parsed };
  } catch (e) {
    return { file: file, data: { items: [], updatedAt: '' } };
  }
}

function writeArchive_(file, data) {
  data.updatedAt = new Date().toISOString();
  file.setContent(JSON.stringify(data, null, 2));
  return data;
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
  // %PDF- => 37, 80, 68, 70, 45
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

function doGet(e) {
  try {
    var op = (e && e.parameter && e.parameter.op) ? String(e.parameter.op) : 'info';
    var folder = getOrCreateFolder_();
    var folderId = folder.getId();
    var folderUrl = folder.getUrl();

    if (op === 'archive') {
      var arch = readArchive_(folder).data;
      return jsonOutput_({
        ok: true,
        service: 'pump-room-drive',
        version: 1,
        folderId: folderId,
        folderUrl: folderUrl,
        items: sortArchiveItems_(arch.items || []),
        updatedAt: arch.updatedAt || ''
      });
    }

    var archInfo = readArchive_(folder).data;
    return jsonOutput_({
      ok: true,
      service: 'pump-room-drive',
      version: 1,
      ops: ['info', 'archive', 'uploadApprovedPdf', 'removeArchive'],
      folderId: folderId,
      folderUrl: folderUrl,
      archiveCount: (archInfo.items || []).length,
      updatedAt: archInfo.updatedAt || ''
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

    // 僅從索引清單移除，不刪除雲端硬碟上的 PDF 檔案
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
        var saved = writeArchive_(r.file, r.data);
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

    // 上傳已批核簽署的 PDF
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
      savedArch = writeArchive_(arch.file, arch.data);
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
