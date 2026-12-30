/**
 * 三頁 A4 橫向 PDF 報表頁（支援承辦商專案預覽 ?project=ID 與管理員已簽署列印 ?project=ID&view=admin）
 * 重要：管理員簽名僅在 view=admin 且已解鎖、且專案已批核時顯示於報表
 */
(() => {
  const S = window.Store;
  const AS = window.AdminStore;
  const DS = window.DriveSync;
  const RR = window.ReportRender;
  const PE = window.PdfExport;
  const esc = S.escapeHtml;

  const params = new URLSearchParams(location.search);
  const projectParam = params.get('project') || params.get('round');
  const isAdminView = params.get('view') === 'admin';

  const backLink = document.getElementById('backLink');
  const projTitleLabel = document.getElementById('projTitleLabel');
  const projStatusBadge = document.getElementById('projStatusBadge');
  const statusNotice = document.getElementById('statusNotice');
  const sheetsStack = document.getElementById('sheetsStack');
  const reportDriveAction = document.getElementById('reportDriveAction');
  const btnDownloadPdf = document.getElementById('btnDownloadPdf');

  let storeData = null;
  let project = null;
  let isSampleTemp = false;
  let adminReviewerSign = null;

  if (isAdminView) {
    if (!AS.isUnlocked()) {
      document.getElementById('reportWrap').innerHTML = `
        <div class="card card-head card-head-admin" style="max-width:480px;margin:30px auto;">
          <h1>請先解鎖管理員介面</h1>
          <p class="sub">檢視與列印管理員已簽署報表需要輸入 PIN 解鎖。</p>
          <p style="margin-top:14px;"><a class="btn btn-dark" href="admin.html">前往管理員登入</a></p>
        </div>`;
      sheetsStack.innerHTML = '';
      backLink.href = 'admin.html';
      backLink.innerHTML = '<span class="brand-dot brand-dot-admin">管</span>← 返回管理員';
      document.getElementById('btnToggleSettings').disabled = true;
      document.getElementById('btnDownloadHtml').disabled = true;
      btnDownloadPdf.disabled = true;
      document.getElementById('btnPrintPdf').disabled = true;
      return;
    }

    storeData = AS.load();
    project = AS.getProject(storeData, projectParam);
    backLink.href = project ? `admin.html?review=${encodeURIComponent(project.id)}` : 'admin.html';
    backLink.innerHTML = '<span class="brand-dot brand-dot-admin">管</span>← 返回審批';
    if (project && project.adminStatus === 'approved' && project.approval) {
      const rv = AS.getReviewer(storeData, project.approval.reviewerId);
      adminReviewerSign = rv ? rv.sign : null;
    }
  } else {
    storeData = S.load();
    if (projectParam === 'sample') {
      project = S.createSampleProject();
      isSampleTemp = true;
      backLink.href = 'index.html';
      backLink.innerHTML = '<span class="brand-dot">消</span>← 返回主頁';
    } else {
      project = S.resolveProject(storeData, projectParam);
      backLink.href = project ? `project.html?id=${encodeURIComponent(project.id)}` : 'index.html';
      backLink.innerHTML = '<span class="brand-dot">消</span>← 返回專案';
    }
  }

  if (!project) {
    document.getElementById('reportWrap').innerHTML = `
      <div class="card card-head" style="max-width:480px;margin:30px auto;">
        <h1>找不到此專案</h1>
        <p class="sub">請先建立巡查專案，或從收件匣開啟已提交的專案。</p>
        <p style="margin-top:14px;"><a class="btn btn-primary" href="${isAdminView ? 'admin.html' : 'index.html'}">返回</a></p>
      </div>`;
    sheetsStack.innerHTML = '';
    return;
  }

  function currentStatus() {
    return isAdminView ? project.adminStatus : project.status;
  }

  function saveCurrentStore() {
    if (isSampleTemp) return;
    if (isAdminView) AS.save(storeData);
    else S.save(storeData);
  }

  function renderDriveAction() {
    if (!reportDriveAction) return;
    const st = currentStatus();
    if (isAdminView && st === 'approved') {
      if (project.driveFile && project.driveFile.url) {
        reportDriveAction.innerHTML = `<a class="btn btn-sm btn-drive" href="${esc(project.driveFile.url)}" target="_blank" rel="noopener">開啟 Drive PDF</a>`;
      } else if (DS && DS.isConfigured()) {
        reportDriveAction.innerHTML = `<button type="button" class="btn btn-sm btn-drive" id="btnBackupDrive">備份至 Google Drive</button>`;
        document.getElementById('btnBackupDrive').addEventListener('click', handleDriveUpload);
      } else {
        reportDriveAction.innerHTML = `<a class="btn btn-sm" href="admin.html?view=settings">設定 Drive 存檔</a>`;
      }
      return;
    }
    const contractorDriveUrl = project.review?.driveUrl || (DS ? (DS.findByProjectId(project.id)?.url || '') : '');
    if (!isAdminView && st === 'approved' && contractorDriveUrl) {
      reportDriveAction.innerHTML = `<a class="btn btn-sm btn-drive" href="${esc(contractorDriveUrl)}" target="_blank" rel="noopener">開啟 Drive PDF</a>`;
      return;
    }
    reportDriveAction.innerHTML = '';
  }

  async function handleDriveUpload() {
    const btn = document.getElementById('btnBackupDrive');
    if (btn) {
      btn.disabled = true;
      btn.textContent = '產生 PDF...';
    }
    try {
      const pdfRes = await PE.generatePdf(project, {
        isAdminView: true,
        adminReviewerSign,
        onProgress: (cur, total, msg) => {
          if (btn) btn.textContent = msg || `產生 ${cur}/${total}...`;
        }
      });
      if (btn) btn.textContent = '上傳至 Google Drive...';
      const up = await DS.uploadApprovedPdf({
        project,
        base64: pdfRes.base64,
        filename: pdfRes.filename
      });
      const updated = AS.setDriveFile(project.id, {
        id: up.id,
        url: up.url,
        name: up.name,
        uploadedAt: new Date().toISOString()
      });
      storeData = AS.load();
      project = AS.getProject(storeData, updated.id) || updated;
      renderDriveAction();
      syncHeaderAndNotices();
      S.toast('已備份 PDF 至 Google Drive');
    } catch (err) {
      if (btn) {
        btn.disabled = false;
        btn.textContent = '備份至 Google Drive';
      }
      alert('備份至 Google Drive 失敗：' + (err && err.message ? err.message : err));
    }
  }

  function syncHeaderAndNotices() {
    const st = currentStatus();
    projTitleLabel.textContent = project.name || '';
    projStatusBadge.className = `status-badge ${S.statusClass(st)}`;
    projStatusBadge.textContent = S.statusLabel(st);
    document.title = `${project.name} · PDF 報表`;

    const stats = S.projectStats(project);
    const notices = [];
    if (isSampleTemp) {
      notices.push(`<div class="banner banner-info">這是 2026年10月 原 PDF 示範資料預覽（不會儲存在裝置）。</div>`);
    } else if (st !== 'approved') {
      notices.push(`<div class="banner banner-warn"><strong>此報表尚未批核</strong>（目前狀態：${esc(S.statusLabel(st))}），接收方簽署欄將保持空白。</div>`);
    } else if (!isAdminView) {
      const driveUrl = project.review?.driveUrl || (DS ? (DS.findByProjectId(project.id)?.url || '') : '');
      notices.push(`<div class="banner banner-ok">此專案已由管理員批核。${driveUrl ? `<a href="${esc(driveUrl)}" target="_blank" rel="noopener" style="font-weight:700;margin-left:6px;">開啟 Google Drive 已簽署 PDF →</a>` : '已簽署 PDF 報表請由管理員端輸出提供。'}</div>`);
    } else if (project.driveFile && project.driveFile.url) {
      notices.push(`<div class="banner banner-ok">已備份至 Google Drive：<a href="${esc(project.driveFile.url)}" target="_blank" rel="noopener" style="font-weight:700;">${esc(project.driveFile.name || '開啟 PDF 副本')} →</a></div>`);
    }
    if (stats.done === 0) {
      notices.push(`<div class="banner banner-warn">此專案目前尚未有任何泵房記錄。</div>`);
    }
    statusNotice.innerHTML = notices.join('');
    renderDriveAction();
  }

  function syncSettingsInputs() {
    if (!project.report) project.report = { pageDates: {} };
    if (!project.report.pageDates) project.report.pageDates = {};
    const derived = S.derivePageDates(project);
    document.getElementById('setYear').value = project.year || String((project.createdDate || S.todayISO()).slice(0, 4));

    [1, 2, 3].forEach(p => {
      const ov = project.report.pageDates[p] || {};
      const mEl = document.getElementById(`p${p}Month`);
      const dEl = document.getElementById(`p${p}Day`);
      mEl.value = ov.month || '';
      dEl.value = ov.day || '';
      mEl.placeholder = derived[p]?.month || '自動';
      dEl.placeholder = derived[p]?.day || '自動';
    });
  }

  function renderSheets() {
    const allowLinks = !isAdminView && !isSampleTemp;
    sheetsStack.innerHTML = RR.buildAllSheetsHTML(project, {
      isAdminView,
      adminReviewerSign,
      interactiveLinks: allowLinks,
      signFormat: 'svg'
    });
    syncHeaderAndNotices();
  }

  function downloadStandaloneHtml() {
    const res = RR.buildStandaloneHtml(project, {
      isAdminView,
      adminReviewerSign,
      signFormat: 'svg'
    });
    const safe = res.title.replace(/[\\/:*?"<>|]+/g, '_').trim();
    S.download(res.html, `${safe}.html`, 'text/html;charset=utf-8');
    S.toast(`已下載 ${safe}.html`);
  }

  async function downloadPdfFile() {
    const orig = btnDownloadPdf.textContent;
    btnDownloadPdf.disabled = true;
    try {
      const res = await PE.generatePdf(project, {
        isAdminView,
        adminReviewerSign,
        onProgress: (cur, total, msg) => {
          btnDownloadPdf.textContent = msg || `產生 ${cur}/${total}...`;
        }
      });
      PE.downloadPdf(res.blob, res.filename);
      S.toast(`已下載 ${res.filename}`);
    } catch (err) {
      alert('產生 PDF 失敗：' + (err && err.message ? err.message : err));
    } finally {
      btnDownloadPdf.disabled = false;
      btnDownloadPdf.textContent = orig;
    }
  }

  // 事件
  const settingsCard = document.getElementById('settingsCard');
  document.getElementById('btnToggleSettings').addEventListener('click', () => settingsCard.classList.toggle('hidden'));
  document.getElementById('btnCloseSettings').addEventListener('click', () => settingsCard.classList.add('hidden'));
  document.getElementById('btnPrintPdf').addEventListener('click', () => window.print());
  document.getElementById('btnDownloadHtml').addEventListener('click', downloadStandaloneHtml);
  btnDownloadPdf.addEventListener('click', downloadPdfFile);

  document.getElementById('setYear').addEventListener('input', e => {
    project.year = e.target.value;
    saveCurrentStore();
    renderSheets();
  });

  [1, 2, 3].forEach(p => {
    ['Month', 'Day'].forEach(part => {
      document.getElementById(`p${p}${part}`).addEventListener('input', e => {
        if (!project.report) project.report = { pageDates: {} };
        if (!project.report.pageDates) project.report.pageDates = {};
        if (!project.report.pageDates[p]) project.report.pageDates[p] = { month: '', day: '' };
        project.report.pageDates[p][part.toLowerCase()] = e.target.value;
        saveCurrentStore();
        renderSheets();
      });
    });
  });

  syncSettingsInputs();
  renderSheets();
})();
