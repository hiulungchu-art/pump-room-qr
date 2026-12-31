/**
 * 管理員審批中心（統一資料庫、免手動匯入、直接檢視 3 頁 PDF 並原地簽名批核）
 * - 與承辦商頁面共用 Store（pumpqr_v2），啟用 Google Drive/Apps Script 後自動跨裝置同步
 * - 管理員原始簽名僅存於管理員本機瀏覽器 localStorage，絕不上傳雲端或放入公開連結
 */
(() => {
  const CFG = window.PUMP_ROOM_CONFIG;
  const S = window.Store;
  const AS = window.AdminStore;
  const DS = window.DriveSync;
  const PE = window.PdfExport;
  const RR = window.ReportRender;
  const Share = window.Share;
  const Sign = window.Sign;
  const esc = S.escapeHtml;

  const app = document.getElementById('app');
  const pdfStage = document.getElementById('adminPdfStage');
  const reviewBelow = document.getElementById('reviewBelow');
  const modalRoot = document.getElementById('modalRoot');
  const navEl = document.getElementById('adminNav');

  const ISSUE_MEANING = {
    L: '遺失要補回',
    R: '要維修',
    X: '要更換',
    S: '建議加'
  };

  const params = new URLSearchParams(location.search);
  let reviewId = params.get('review');
  let activeView = params.get('view') === 'settings' ? 'settings' : (reviewId ? 'review' : 'inbox');
  let inboxFilter = null; // 首次依資料自動決定
  let syncState = { status: DS.isConfigured() ? 'idle' : 'local', msg: '' };
  let lastPullAt = 0;
  let uploadInFlight = {};
  const sessionReviewerSigns = {}; // 若勾選「不記住簽名」，僅本次瀏覽器分頁保留預覽

  async function init() {
    // 若使用者從舊版 #p= 連結打開，仍靜默合併進統一 Store
    if (location.hash && location.hash.includes('#p=')) {
      try {
        const payload = await Share.decode(location.hash);
        const res = AS.importSubmission(payload);
        reviewId = res.project.id;
        activeView = 'review';
        history.replaceState(null, '', `admin.html?review=${encodeURIComponent(reviewId)}`);
        S.toast(`已載入「${res.project.name}」`);
      } catch (e) {
        S.toast('無法讀取舊連結資料：' + (e.message || ''), true);
        history.replaceState(null, '', location.pathname + location.search);
      }
    }

    renderNav();
    renderCurrent();

    if (DS.isConfigured()) {
      await syncFromCloud(false);
    }

    // 切換回分頁時自動拉取最新進度
    const onFocusSync = () => {
      if (!DS.isConfigured()) return;
      if (Date.now() - lastPullAt < 5000) return;
      syncFromCloud(false);
    };
    window.addEventListener('focus', onFocusSync);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') onFocusSync();
    });
  }

  function renderNav() {
    navEl.innerHTML = `
      <a class="btn btn-sm ${activeView === 'inbox' ? 'btn-dark' : ''}" href="admin.html">審批列表</a>
      <a class="btn btn-sm ${activeView === 'settings' ? 'btn-dark' : ''}" href="admin.html?view=settings">簽名與設定</a>
      <a class="btn btn-sm" href="index.html">承辦商主頁</a>
    `;
  }

  function renderCurrent() {
    if (activeView === 'settings') {
      clearPdfStage();
      renderSettings();
    } else if (activeView === 'review' && reviewId) {
      renderReview(reviewId);
    } else {
      clearPdfStage();
      renderInbox();
    }
  }

  function clearPdfStage() {
    pdfStage.classList.add('hidden');
    pdfStage.innerHTML = '';
    reviewBelow.innerHTML = '';
  }

  function syncPillHTML() {
    if (!DS.isConfigured()) {
      return `<span class="sync-pill">本機模式（同一瀏覽器即時互通）</span>`;
    }
    if (syncState.status === 'busy') return `<span class="sync-pill busy">雲端同步中...</span>`;
    if (syncState.status === 'ok') return `<span class="sync-pill ok">雲端已同步</span>`;
    if (syncState.status === 'warn') return `<span class="sync-pill warn">${esc(syncState.msg || '同步異常，顯示本機')}</span>`;
    return `<span class="sync-pill">待同步</span>`;
  }

  async function syncFromCloud(showToast) {
    lastPullAt = Date.now();
    syncState = { status: 'busy', msg: '' };
    updateSyncPillInPlace();
    const res = await DS.pullProjects();
    if (res.ok) {
      syncState = { status: 'ok', msg: '' };
      if (res.changed) renderCurrent();
      else updateSyncPillInPlace();
      if (showToast) S.toast('已同步最新巡查資料');
    } else {
      syncState = { status: 'warn', msg: res.error ? '暫用本機資料' : '同步異常' };
      updateSyncPillInPlace();
      if (showToast && res.error) S.toast(res.error, true);
    }
  }

  function updateSyncPillInPlace() {
    const el = document.getElementById('adminSyncPillWrap');
    if (el) el.innerHTML = syncPillHTML();
  }

  function getReviewerSign(project) {
    if (!project) return null;
    if (sessionReviewerSigns[project.id]) return sessionReviewerSigns[project.id];
    const rvId = project.review?.reviewerId || project.approval?.reviewerId;
    if (rvId) {
      const rv = AS.getReviewer(rvId);
      if (rv && rv.sign) return rv.sign;
    }
    return null;
  }

  function driveUrlForProject(p) {
    if (p?.driveFile?.url) return p.driveFile.url;
    if (p?.review?.driveUrl) return p.review.driveUrl;
    const found = p && DS ? DS.findByProjectId(p.id) : null;
    return found ? found.url : '';
  }

  async function generateAndUploadPdf(p, onStatus) {
    const reviewerSign = getReviewerSign(p);
    const pdfRes = await PE.generatePdf(p, {
      isAdminView: true,
      adminReviewerSign: reviewerSign,
      onProgress: (cur, total, msg) => {
        if (onStatus) onStatus('busy', msg || `正在產生第 ${cur} / ${total} 頁 PDF...`);
      }
    });
    if (onStatus) onStatus('busy', `正在上傳 ${pdfRes.filename} 至 Google Drive...`);
    const up = await DS.uploadApprovedPdf({
      project: p,
      base64: pdfRes.base64,
      filename: pdfRes.filename
    });
    const updated = AS.setDriveFile(p.id, {
      id: up.id,
      url: up.url,
      name: up.name,
      uploadedAt: new Date().toISOString()
    });
    // 同步將更新後的專案（含 driveUrl）寫回雲端資料庫
    DS.pushProject(updated);
    return { updated, upload: up, pdf: pdfRes };
  }

  // ==================== 審批列表（免匯入，直接顯示全部專案） ====================
  function renderInbox() {
    const projects = AS.listProjects();
    const counts = {
      all: projects.length,
      submitted: projects.filter(p => p.status === 'submitted').length,
      draft: projects.filter(p => !p.status || p.status === 'draft').length,
      returned: projects.filter(p => p.status === 'returned').length,
      approved: projects.filter(p => p.status === 'approved').length
    };

    if (inboxFilter === null) {
      inboxFilter = counts.submitted > 0 ? 'submitted' : (counts.all > 0 ? 'all' : 'submitted');
    }

    const filtered = projects
      .filter(p => {
        if (inboxFilter === 'all') return true;
        if (inboxFilter === 'draft') return !p.status || p.status === 'draft';
        return p.status === inboxFilter;
      })
      .sort((a, b) =>
        String(b.updatedAt || b.createdDate || '').localeCompare(String(a.updatedAt || a.createdDate || ''))
      );

    const cardsHTML = filtered.length ? filtered.map(p => {
      const st = S.projectStats(p);
      const statusTxt = S.statusLabel(p.status);
      const statusCls = S.statusClass(p.status);
      const driveUrl = driveUrlForProject(p);
      const reviewerName = p.review?.status === 'approved' ? (p.review.reviewer || '') : '';
      return `
        <div class="proj-card" style="cursor:pointer;" data-open-review="${esc(p.id)}">
          <div class="row-between">
            <span class="proj-title">${esc(p.name)}</span>
            <span class="status-badge ${statusCls}">${esc(statusTxt)}</span>
          </div>
          <div class="proj-meta">
            <span>承辦商：${esc(p.contractorOrg || '-')}</span>
            <span>巡查人員：${esc(p.submission?.name || p.inspector || '-')}</span>
            <span>創建：${esc(S.fmtDateShort(p.createdDate))}</span>
            ${p.submission?.at ? `<span>提交：${esc(S.fmtDateTime(p.submission.at))}</span>` : ''}
          </div>
          <div class="proj-foot">
            <div class="row">
              <span class="chip ${st.done === st.total ? 'chip-ok' : ''}">${st.done} / ${st.total} 間</span>
              ${st.issues > 0 ? `<span class="chip chip-bad">${st.issues} 項需跟進</span>` : '<span class="chip chip-ok">無異常</span>'}
              ${reviewerName ? `<span class="chip chip-ok">已由 ${esc(reviewerName)} 批核</span>` : ''}
              ${driveUrl ? `<span class="chip chip-ok">Drive 已存檔</span>` : ''}
            </div>
            <div class="row">
              ${driveUrl ? `<a class="btn btn-sm btn-drive" href="${esc(driveUrl)}" target="_blank" rel="noopener" data-stop="1">開啟 Drive PDF</a>` : ''}
              <a class="btn btn-sm btn-dark" href="admin.html?review=${encodeURIComponent(p.id)}">${p.status === 'submitted' ? '檢視 PDF 並批核 →' : '檢視 PDF →'}</a>
            </div>
          </div>
        </div>`;
    }).join('') : `
      <div style="text-align:center;padding:28px 12px;color:var(--muted);">
        ${projects.length === 0
          ? `<p style="margin:0 0 10px;">目前尚未有任何巡查專案。</p>
             <p class="sub">承辦商在「承辦商主頁」建立並填寫完成後，專案會直接出現在這裡（免手動匯入）。</p>
             <p style="margin-top:12px;"><a class="btn btn-sm" href="index.html">前往承辦商主頁</a></p>`
          : '此分類目前沒有專案。'}
      </div>`;

    const cloudTipBanner = !DS.isConfigured() ? `
      <div class="banner banner-info">
        同一裝置填寫的專案已自動即時顯示；如需「<strong>承辦商手機填 → 管理員電腦看</strong>」跨裝置自動同步＋自動存檔 PDF 到 Google Drive，請到 <a href="admin.html?view=settings" style="font-weight:700;">簽名與設定 →</a> 填入一次性的 Apps Script 網址。
      </div>` : '';

    app.innerHTML = `
      <section class="hero hero-admin">
        <div class="row-between" style="align-items:flex-start;">
          <div>
            <div class="eyebrow">Admin · Approval Center</div>
            <h1>管理員審批中心</h1>
            <p class="sub">承辦商填妥並提交後會直接顯示於此，點選專案即可直接檢視完整 3 頁 PDF 並簽名批核。</p>
          </div>
          <div class="row">
            <span id="adminSyncPillWrap">${syncPillHTML()}</span>
            ${DS.isConfigured() ? `<button type="button" class="btn btn-sm btn-glass" id="btnAdminRefresh">重新整理</button>` : ''}
          </div>
        </div>
        <div class="hero-stats">
          <div class="hero-stat"><b>${counts.submitted}</b><span>待審批</span></div>
          <div class="hero-stat"><b>${counts.approved}</b><span>已批核</span></div>
          <div class="hero-stat"><b>${counts.all}</b><span>全部</span></div>
        </div>
      </section>

      ${cloudTipBanner}

      <div class="card">
        <div class="row-between" style="margin-bottom:12px;">
          <div class="filter-pills" id="inboxFilters">
            <button type="button" class="pill-btn ${inboxFilter === 'submitted' ? 'active' : ''}" data-f="submitted">待審批 (${counts.submitted})</button>
            <button type="button" class="pill-btn ${inboxFilter === 'draft' ? 'active' : ''}" data-f="draft">進行中 (${counts.draft})</button>
            <button type="button" class="pill-btn ${inboxFilter === 'returned' ? 'active' : ''}" data-f="returned">已退回 (${counts.returned})</button>
            <button type="button" class="pill-btn ${inboxFilter === 'approved' ? 'active' : ''}" data-f="approved">已批核 (${counts.approved})</button>
            <button type="button" class="pill-btn ${inboxFilter === 'all' ? 'active' : ''}" data-f="all">全部 (${counts.all})</button>
          </div>
        </div>
        ${cardsHTML}
      </div>
    `;

    const refreshBtn = document.getElementById('btnAdminRefresh');
    if (refreshBtn) refreshBtn.addEventListener('click', () => syncFromCloud(true));

    document.getElementById('inboxFilters').addEventListener('click', e => {
      const btn = e.target.closest('[data-f]');
      if (!btn) return;
      inboxFilter = btn.dataset.f;
      renderInbox();
    });

    app.querySelectorAll('[data-open-review]').forEach(card => {
      card.addEventListener('click', e => {
        if (e.target.closest('[data-stop]') || e.target.closest('a')) return;
        location.href = `admin.html?review=${encodeURIComponent(card.dataset.openReview)}`;
      });
    });
  }

  // ==================== PDF 優先審批畫面 ====================
  function renderReview(id) {
    const p = AS.getProject(id);
    if (!p) {
      clearPdfStage();
      app.innerHTML = `
        <div class="card card-head card-head-admin">
          <h1>找不到此專案</h1>
          <p class="sub">${DS.isConfigured() ? '正在確認雲端是否有此專案，或可返回審批列表查看。' : '此裝置尚未找到該專案。'}</p>
          <p style="margin-top:12px;"><a class="btn btn-dark" href="admin.html">← 返回審批列表</a></p>
        </div>`;
      return;
    }

    const st = S.projectStats(p);
    const isApproved = p.status === 'approved';
    const driveUrl = driveUrlForProject(p);
    const adminReviewerSign = isApproved ? getReviewerSign(p) : null;

    // 彙整異常項目（簡潔列於頂端提示條）
    const issueRows = [];
    CFG.ALL_ROOMS.forEach(room => {
      const e = p.entries[room.id];
      if (!e) return;
      (e.checks || []).forEach((v, idx) => {
        if (S.isIssue(v)) {
          issueRows.push({
            room,
            col: CFG.CHECK_COLUMNS[idx].shortLabel,
            code: v,
            meaning: ISSUE_MEANING[v] || '',
            remark: e.remark || ''
          });
        }
      });
    });

    const anomalyHTML = issueRows.length ? `
      <div class="anomaly-strip">
        <strong>需跟進項目（${issueRows.length}）：</strong>
        ${issueRows.slice(0, 8).map(x => `#${x.room.id} ${esc(x.room.roomNo)}（${esc(x.col)}：${esc(x.code)} ${esc(x.meaning)}）`).join('；')}
        ${issueRows.length > 8 ? `… 等共 ${issueRows.length} 項（請展開下方明細查看）` : ''}
      </div>` : '';

    const noteStripHTML = p.submission?.note ? `
      <div class="banner banner-info" style="margin-top:10px;margin-bottom:0;">
        <strong>承辦商備註：</strong>${esc(p.submission.note)}
      </div>` : '';

    const driveBarHTML = isApproved ? `
      <div id="reviewDriveStatus" class="drive-status ${driveUrl ? 'ok' : (uploadInFlight[p.id] ? 'busy' : 'warn')}" style="margin-top:12px;margin-bottom:0;">
        <div class="row-between" style="gap:8px;">
          <span id="reviewDriveStatusText">
            ${uploadInFlight[p.id]
              ? esc(uploadInFlight[p.id])
              : (driveUrl
                ? `已備份至 Google Drive：<strong>${esc(p.driveFile?.name || p.review?.driveFileName || '已簽署 PDF')}</strong>${p.driveFile?.uploadedAt ? `（${esc(S.fmtDateTime(p.driveFile.uploadedAt))}）` : ''}`
                : (DS.isConfigured()
                  ? '尚未備份至 Google Drive，可按上方「備份至 Google Drive」或「重新上傳」。'
                  : '尚未設定 Google Drive 自動存檔網址；若需批核後自動存一份到雲端硬碟，請到「簽名與設定」填入 Apps Script 網址。'))}
          </span>
          <div class="row">
            ${driveUrl && DS.isConfigured() ? `<button type="button" class="btn btn-sm" id="btnReviewDriveUpload">重新上傳</button>` : ''}
            ${!driveUrl && !DS.isConfigured() ? `<a class="btn btn-sm" href="admin.html?view=settings">設定 Drive</a>` : ''}
            <button type="button" class="btn btn-sm" id="btnReviewManualLink">${driveUrl ? '更改連結' : '貼上 Drive 連結'}</button>
          </div>
        </div>
      </div>` : '';

    const returnedBannerHTML = p.status === 'returned' && p.review?.note ? `
      <div class="banner banner-bad" style="margin-top:10px;margin-bottom:0;">
        <strong>已退回修改：</strong>${esc(p.review.note)}
      </div>` : '';

    const approvedNoteHTML = isApproved && p.review?.status === 'approved' ? `
      <div class="banner banner-ok" style="margin-top:10px;margin-bottom:0;">
        <strong>已由 ${esc(p.review.reviewer || '管理員')} 於 ${esc(S.fmtDateTime(p.review.at))} 批核並簽署</strong>
        ${p.review.note ? ` · 備註：${esc(p.review.note)}` : ''}
        ${!adminReviewerSign ? `<div style="font-size:12.5px;margin-top:2px;">提醒：簽名原檔僅保存在簽署那部裝置的瀏覽器；其他裝置請直接開啟 Google Drive 上的已簽署 PDF。</div>` : ''}
      </div>` : '';

    app.innerHTML = `
      <div class="card card-head card-head-admin" style="margin-bottom:6px;">
        <div class="row-between" style="align-items:flex-start;gap:8px;">
          <div>
            <div class="row" style="gap:8px;margin-bottom:4px;">
              <a class="btn btn-sm btn-text" href="admin.html" style="padding:2px 6px 2px 0;color:var(--muted);">← 返回列表</a>
              <span id="adminSyncPillWrap">${syncPillHTML()}</span>
            </div>
            <h1 style="margin:0 0 4px;">${esc(p.name)}</h1>
            <div class="proj-meta" style="margin-bottom:0;">
              <span>承辦商：${esc(p.contractorOrg || '-')}</span>
              <span>巡查人員：${esc(p.submission?.name || p.inspector || '-')}</span>
              <span>創建日期：${esc(S.fmtDateShort(p.createdDate))}</span>
              ${p.submission?.at ? `<span>提交時間：${esc(S.fmtDateTime(p.submission.at))}</span>` : ''}
            </div>
          </div>
          <span class="status-badge ${S.statusClass(p.status)}">${esc(S.statusLabel(p.status))}</span>
        </div>

        <div class="row" style="margin-top:10px;gap:6px;">
          <span class="chip ${st.done === st.total ? 'chip-ok' : ''}">${st.done} / ${st.total} 間已巡查</span>
          ${st.issues > 0 ? `<span class="chip chip-bad">${st.issues} 項需跟進</span>` : '<span class="chip chip-ok">無異常項目</span>'}
        </div>

        ${noteStripHTML}
        ${anomalyHTML}
        ${returnedBannerHTML}
        ${approvedNoteHTML}
        ${driveBarHTML}

        <div class="row" style="margin-top:14px;gap:8px;">
          ${!isApproved ? `
            <button type="button" class="btn btn-ok" id="btnApproveModal">批核並簽署</button>
            <button type="button" class="btn btn-danger" id="btnReturnModal">退回修改</button>
          ` : `
            ${driveUrl
              ? `<a class="btn btn-drive" href="${esc(driveUrl)}" target="_blank" rel="noopener">開啟 Google Drive PDF</a>`
              : (DS.isConfigured() ? `<button type="button" class="btn btn-drive" id="btnReviewDriveUploadTop">備份至 Google Drive</button>` : '')}
            <button type="button" class="btn btn-danger" id="btnRevoke">撤銷批核</button>
          `}
          <button type="button" class="btn" id="btnReviewDlPdf">下載 PDF 檔</button>
          <button type="button" class="btn" id="btnReviewPrint">列印</button>
        </div>
      </div>
    `;

    // 直接渲染完整 3 頁 A4 橫向 PDF 報表於管理員畫面中央
    pdfStage.classList.remove('hidden');
    pdfStage.innerHTML = `<div class="sheets-stack">${RR.buildAllSheetsHTML(p, {
      isAdminView: true,
      adminReviewerSign,
      interactiveLinks: false,
      signFormat: 'svg'
    })}</div>`;

    // 摺疊式逐房明細與審批歷程（不搶版面，有需要才展開）
    const checkHead = CFG.CHECK_COLUMNS.map(c => `<th title="${esc(c.shortLabel)}">${esc(c.shortLabel.slice(0, 2))}</th>`).join('');
    const detailRows = CFG.ALL_ROOMS.map(room => {
      const e = p.entries[room.id];
      const readingTxt = !e ? '-' : (
        room.readingMode === 'check'
          ? `${e.readingCheck || ''}${e.readingNote ? ' ' + e.readingNote : ''}`
          : room.gauges.map((g, i) => `${g.hasDN ? 'DN ' : ''}${e.readings?.[i] ?? ''}`).join('、')
            + (e.readingNote ? `（${e.readingNote}）` : '')
      );
      const ckCells = CFG.CHECK_COLUMNS.map((col, idx) => {
        const val = e?.checks?.[idx] ?? '';
        const qty = col.hasQty && e?.qty?.[col.key] ? `${e.qty[col.key]} ` : '';
        const cls = val === 'S' ? 'ck ck-warn' : (S.isIssue(val) ? 'ck ck-bad' : 'ck');
        return `<td class="${cls}">${esc(qty + val)}</td>`;
      }).join('');
      return `
        <tr class="${e ? '' : 'is-missing'}">
          <td style="text-align:center;font-weight:700;">${room.id}</td>
          <td style="white-space:nowrap;"><strong>${esc(room.roomNo)}</strong><div style="font-size:11px;color:var(--muted);">${esc(room.floor)} ${esc(room.roomType)}</div></td>
          <td style="white-space:nowrap;">${e ? `${esc(e.date)}<br>${esc(e.time)}` : '未巡查'}</td>
          <td style="min-width:120px;">${esc(readingTxt)}</td>
          ${ckCells}
          <td>${esc(e?.remark || '')}</td>
        </tr>`;
    }).join('');

    reviewBelow.innerHTML = `
      <details class="card admin-details-card">
        <summary>查看逐房明細與審批歷程（${st.done} / ${st.total} 間 · ${(p.history || []).length} 筆歷程）</summary>
        <div class="admin-details-body">
          <div class="table-wrap" style="margin-bottom:16px;">
            <table class="review-table">
              <thead>
                <tr><th>#</th><th>房號</th><th>日期 / 時間</th><th>讀數</th>${checkHead}<th>其他</th></tr>
              </thead>
              <tbody>${detailRows}</tbody>
            </table>
          </div>
          <h2>審批歷程</h2>
          <ul class="history-list">
            ${[...(p.history || [])].reverse().map(h => `
              <li>
                <strong>${esc(h.action)}</strong>
                <span class="sub"> · ${esc(h.by || '')} · ${esc(S.fmtDateTime(h.at))}</span>
                ${h.note ? `<div class="sub">${esc(h.note)}</div>` : ''}
              </li>`).join('')}
          </ul>
        </div>
      </details>
    `;

    // 綁定事件
    const btnApprove = document.getElementById('btnApproveModal');
    if (btnApprove) btnApprove.addEventListener('click', () => openApproveModal(p.id));

    const btnReturn = document.getElementById('btnReturnModal');
    if (btnReturn) btnReturn.addEventListener('click', () => openReturnModal(p.id));

    const btnPrint = document.getElementById('btnReviewPrint');
    if (btnPrint) btnPrint.addEventListener('click', () => window.print());

    const btnRevoke = document.getElementById('btnRevoke');
    if (btnRevoke) btnRevoke.addEventListener('click', async () => {
      if (!confirm('確定要撤銷此專案的批核狀態嗎？')) return;
      const updated = AS.revokeApproval(p.id);
      delete sessionReviewerSigns[p.id];
      DS.pushProject(updated);
      S.toast('已撤銷批核');
      renderReview(p.id);
    });

    const btnDlPdf = document.getElementById('btnReviewDlPdf');
    if (btnDlPdf) btnDlPdf.addEventListener('click', async () => {
      const orig = btnDlPdf.textContent;
      btnDlPdf.disabled = true;
      try {
        const pdfRes = await PE.generatePdf(p, {
          isAdminView: true,
          adminReviewerSign: getReviewerSign(p),
          onProgress: (cur, total, msg) => {
            btnDlPdf.textContent = msg || `產生 ${cur}/${total}...`;
          }
        });
        PE.downloadPdf(pdfRes.blob, pdfRes.filename);
        S.toast(`已下載 ${pdfRes.filename}`);
      } catch (err) {
        alert('產生 PDF 失敗：' + (err && err.message ? err.message : err));
      } finally {
        btnDlPdf.disabled = false;
        btnDlPdf.textContent = orig;
      }
    });

    const triggerUpload = () => startAutoUpload(p.id);
    const btnUp1 = document.getElementById('btnReviewDriveUpload');
    if (btnUp1) btnUp1.addEventListener('click', triggerUpload);
    const btnUp2 = document.getElementById('btnReviewDriveUploadTop');
    if (btnUp2) btnUp2.addEventListener('click', triggerUpload);

    const btnManualLink = document.getElementById('btnReviewManualLink');
    if (btnManualLink) btnManualLink.addEventListener('click', () => openManualDriveLinkModal(p));
  }

  async function startAutoUpload(projectId) {
    const p = AS.getProject(projectId);
    if (!p || !DS.isConfigured()) return;
    uploadInFlight[projectId] = '正在產生 3 頁已簽署 PDF...';
    const box = document.getElementById('reviewDriveStatus');
    const txt = document.getElementById('reviewDriveStatusText');
    if (box) box.className = 'drive-status busy';
    if (txt) txt.textContent = uploadInFlight[projectId];
    try {
      const res = await generateAndUploadPdf(p, (cls, msg) => {
        uploadInFlight[projectId] = msg;
        const b = document.getElementById('reviewDriveStatus');
        const t = document.getElementById('reviewDriveStatusText');
        if (b) b.className = `drive-status ${cls}`;
        if (t) t.textContent = msg;
      });
      delete uploadInFlight[projectId];
      S.toast('已自動備份 PDF 至 Google Drive');
      if (activeView === 'review' && reviewId === projectId) renderReview(res.updated.id);
    } catch (err) {
      delete uploadInFlight[projectId];
      const b = document.getElementById('reviewDriveStatus');
      const t = document.getElementById('reviewDriveStatusText');
      const msg = '自動上傳失敗：' + (err && err.message ? err.message : err);
      if (b) b.className = 'drive-status err';
      if (t) t.textContent = msg;
      S.toast(msg, true);
    }
  }

  function openManualDriveLinkModal(p) {
    modalRoot.innerHTML = `
      <div class="modal-bg" id="mlBg">
        <div class="modal" role="dialog" aria-modal="true">
          <h2>手動貼上 Google Drive 連結</h2>
          <p class="sub" style="margin-bottom:10px;">貼上已上傳到 Google Drive 的 PDF 分享連結（例如 <code>https://drive.google.com/file/d/.../view</code>）。</p>
          <div class="field">
            <label class="label">Google Drive PDF 連結</label>
            <input class="input input-box" id="mlUrl" value="${esc(driveUrlForProject(p))}" placeholder="https://drive.google.com/file/d/.../view" />
          </div>
          <div class="field">
            <label class="label">顯示檔名<span class="hint">選填</span></label>
            <input class="input input-box" id="mlName" value="${esc(p.driveFile?.name || PE.makeFilename(p, true))}" />
          </div>
          <div id="mlErr" class="banner banner-bad hidden"></div>
          <div class="modal-actions">
            ${p.driveFile?.url ? `<button type="button" class="btn btn-danger" id="mlClear" style="margin-right:auto;">清除連結</button>` : ''}
            <button type="button" class="btn" id="mlCancel">取消</button>
            <button type="button" class="btn btn-dark" id="mlSave">儲存連結</button>
          </div>
        </div>
      </div>`;

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('mlCancel').addEventListener('click', close);
    document.getElementById('mlBg').addEventListener('click', e => { if (e.target.id === 'mlBg') close(); });

    const btnClear = document.getElementById('mlClear');
    if (btnClear) btnClear.addEventListener('click', () => {
      const updated = AS.clearDriveFile(p.id);
      if (updated) DS.pushProject(updated);
      close();
      S.toast('已清除連結記錄');
      renderReview(p.id);
    });

    document.getElementById('mlSave').addEventListener('click', () => {
      const raw = document.getElementById('mlUrl').value.trim();
      const norm = DS.validateDriveUrl(raw);
      const errEl = document.getElementById('mlErr');
      if (!norm) {
        errEl.textContent = '請輸入有效的 Google Drive 檔案連結（需包含 drive.google.com/file/d/...）。';
        errEl.classList.remove('hidden');
        return;
      }
      const name = document.getElementById('mlName').value.trim() || PE.makeFilename(p, true);
      const updated = AS.setDriveFile(p.id, { id: '', url: norm, name, uploadedAt: new Date().toISOString() });
      DS.pushProject(updated);
      close();
      S.toast('已更新 Google Drive 連結');
      renderReview(p.id);
    });
  }

  // ==================== 原地簽名並批核 Modal（不中斷跳轉去設定頁） ====================
  function openApproveModal(projectId) {
    const adminData = AS.load();
    const p = AS.getProject(projectId);
    if (!p) return;

    const hasSaved = adminData.reviewers.length > 0;
    const savedOptionsHTML = hasSaved ? adminData.reviewers.map((r, i) => {
      const url = Sign.toDataURL(r.sign);
      return `
        <label class="reviewer-option">
          <input type="radio" name="rvPick" value="${esc(r.id)}" ${i === 0 ? 'checked' : ''} />
          <div class="info">
            <strong>${esc(r.name)}</strong>
            <div class="sub">${esc(r.org)}</div>
          </div>
          <div class="sign-preview" style="min-width:100px;height:44px;">
            ${url ? `<img src="${url}" style="max-height:34px;max-width:110px;" alt="" />` : '<span class="sub">無簽名</span>'}
          </div>
        </label>`;
    }).join('') + `
      <label class="reviewer-option">
        <input type="radio" name="rvPick" value="__new__" />
        <div class="info"><strong>即時手寫／上傳新簽名</strong><div class="sub">直接在這裡簽署本次批核</div></div>
      </label>` : '';

    const inlinePanelHTML = `
      <div id="inlineSignPanel" class="inline-sign-panel ${hasSaved ? 'hidden' : ''}">
        <div class="grid-2" style="gap:10px;margin-bottom:10px;">
          <div class="field" style="margin:0;">
            <label class="label">簽署人姓名<span class="req">*</span></label>
            <input class="input input-box" id="inRvName" value="Chu Hiu Lung/OR KA HO" />
          </div>
          <div class="field" style="margin:0;">
            <label class="label">單位</label>
            <input class="input input-box" id="inRvOrg" value="${esc(adminData.settings.defaultOrg || '香港理工大學職員')}" />
          </div>
        </div>
        <div class="field" style="margin-bottom:8px;">
          <div class="row-between" style="margin-bottom:6px;">
            <label class="label" style="margin:0;">手寫簽名或上傳簽名圖<span class="req">*</span></label>
            <div class="row">
              <label class="btn btn-sm" style="cursor:pointer;">上傳圖片<input type="file" id="inRvUpload" accept="image/*" hidden /></label>
              <button type="button" class="btn btn-sm btn-text" id="inRvClear">清除</button>
            </div>
          </div>
          <div id="inRvSignBox"></div>
        </div>
        <label class="row" style="font-size:13px;cursor:pointer;gap:6px;">
          <input type="checkbox" id="inRvRemember" checked style="width:16px;height:16px;accent-color:#1f2937;" />
          <span>記住這個簽名，下次批核自動使用</span>
        </label>
      </div>`;

    modalRoot.innerHTML = `
      <div class="modal-bg" id="apBg">
        <div class="modal" role="dialog" aria-modal="true">
          <h2>批核並簽署</h2>
          <p class="sub" style="margin-bottom:10px;">
            確認後會立刻把簽名蓋上全部 3 頁 PDF 報表${DS.isConfigured() ? '，並<strong>自動備份 PDF 副本至 Google Drive</strong>' : ''}（原始簽名僅留在本機瀏覽器）。
          </p>
          ${savedOptionsHTML}
          ${inlinePanelHTML}
          <div class="field" style="margin-top:12px;">
            <label class="label">批核備註<span class="hint">選填</span></label>
            <textarea class="input input-box" id="apNote" placeholder="可留空"></textarea>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" id="apCancel">取消</button>
            <button type="button" class="btn btn-ok" id="apConfirm">確認批核並簽署</button>
          </div>
        </div>
      </div>`;

    const pad = Sign.mount(document.getElementById('inRvSignBox'), { placeholder: '在此處直接手寫簽名' });
    document.getElementById('inRvClear').addEventListener('click', () => pad.clear());
    document.getElementById('inRvUpload').addEventListener('change', async e => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const sig = await Sign.fromFile(file);
        pad.setValue(sig);
        S.toast('已載入簽名圖片');
      } catch (err) {
        alert(err.message || '圖片載入失敗');
      }
      e.target.value = '';
    });

    if (hasSaved) {
      const panel = document.getElementById('inlineSignPanel');
      modalRoot.querySelectorAll('input[name="rvPick"]').forEach(r => {
        r.addEventListener('change', () => {
          panel.classList.toggle('hidden', r.value !== '__new__' || !r.checked);
        });
      });
    }

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('apCancel').addEventListener('click', close);
    document.getElementById('apBg').addEventListener('click', e => { if (e.target.id === 'apBg') close(); });

    document.getElementById('apConfirm').addEventListener('click', async () => {
      const pickedEl = modalRoot.querySelector('input[name="rvPick"]:checked');
      const useInline = !hasSaved || (pickedEl && pickedEl.value === '__new__');
      const note = document.getElementById('apNote').value.trim();

      let reviewerId = '';
      if (useInline) {
        const name = document.getElementById('inRvName').value.trim();
        const org = document.getElementById('inRvOrg').value.trim() || '香港理工大學職員';
        const sign = pad.getValue();
        const remember = document.getElementById('inRvRemember').checked;
        if (!name) return alert('請填寫簽署人姓名');
        if (!sign) return alert('請先手寫簽名或上傳簽名圖片');
        if (remember) {
          const rv = AS.addReviewer({ name, org, sign });
          reviewerId = rv.id;
        } else {
          // 僅此次使用：寫入臨時狀態並記在本次分頁記憶體
          sessionReviewerSigns[projectId] = sign;
          const store = window.Store;
          const d = store.load();
          const proj = store.getProject(d, projectId);
          if (!proj) return;
          const nowIso = new Date().toISOString();
          proj.status = 'approved';
          proj.review = {
            status: 'approved',
            at: nowIso,
            reviewerId: '',
            reviewer: name,
            reviewerOrg: org,
            note,
            driveUrl: proj.driveFile?.url || '',
            driveFileName: proj.driveFile?.name || '',
            comments: {}
          };
          proj.updatedAt = nowIso;
          if (!Array.isArray(proj.history)) proj.history = [];
          proj.history.push({ at: nowIso, action: '批核並簽署', by: name, note });
          store.save(d);
          close();
          DS.pushProject(proj);
          S.toast('已批核並套用簽名');
          renderReview(projectId);
          if (DS.isConfigured()) startAutoUpload(projectId);
          return;
        }
      } else {
        if (!pickedEl) return alert('請選擇簽署人');
        reviewerId = pickedEl.value;
      }

      const updated = AS.approve(projectId, reviewerId, note);
      delete sessionReviewerSigns[projectId];
      close();
      DS.pushProject(updated);
      S.toast('已批核並自動簽署於 3 頁 PDF');
      renderReview(projectId);

      if (DS.isConfigured()) {
        startAutoUpload(projectId);
      }
    });
  }

  function openReturnModal(projectId) {
    const p = AS.getProject(projectId);
    if (!p) return;

    modalRoot.innerHTML = `
      <div class="modal-bg" id="rtBg">
        <div class="modal" role="dialog" aria-modal="true">
          <h2>退回承辦商修改</h2>
          <p class="sub" style="margin-bottom:10px;">退回後承辦商打開同一網站即可直接看到說明並修改重新提交。</p>
          <div class="field">
            <label class="label">需修改說明<span class="req">*</span></label>
            <textarea class="input input-box" id="rtNote" placeholder="例如：請補填第 14 號房壓力讀數、更新檢查日期...">${esc(p.review?.note || '')}</textarea>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" id="rtCancel">取消</button>
            <button type="button" class="btn btn-danger" id="rtConfirm">確認退回</button>
          </div>
        </div>
      </div>`;

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('rtCancel').addEventListener('click', close);
    document.getElementById('rtBg').addEventListener('click', e => { if (e.target.id === 'rtBg') close(); });
    document.getElementById('rtConfirm').addEventListener('click', () => {
      const note = document.getElementById('rtNote').value.trim();
      if (!note) return alert('請填寫需修改說明');
      const updated = AS.returnProject(projectId, note);
      DS.pushProject(updated);
      close();
      S.toast('已退回給承辦商修改');
      renderReview(projectId);
    });
  }

  // ==================== 簽名與設定頁 ====================
  function renderSettings() {
    const data = AS.load();
    const driveCfg = DS.getConfig();
    const cachedArch = DS.getCachedArchive();
    const folderUrl = cachedArch.folderUrl || driveCfg.folderUrl || '';
    const srcLabel = driveCfg.source === 'local'
      ? '本機瀏覽器覆寫'
      : (driveCfg.source === 'config' ? 'config.js 預設' : '未設定');

    const listHTML = data.reviewers.length ? data.reviewers.map(r => {
      const url = Sign.toDataURL(r.sign);
      return `
        <div class="reviewer-option" style="cursor:default;">
          <div class="info">
            <strong>${esc(r.name)}</strong>
            <div class="sub">${esc(r.org)}</div>
          </div>
          <div class="sign-preview" style="min-width:120px;height:52px;">
            ${url ? `<img src="${url}" style="max-height:40px;max-width:140px;" alt="Signature" />` : '<span class="sub">未設定簽名</span>'}
          </div>
          <div class="row">
            <button type="button" class="btn btn-sm" data-edit-rv="${esc(r.id)}">編輯</button>
            <button type="button" class="btn btn-sm btn-danger" data-del-rv="${esc(r.id)}">刪</button>
          </div>
        </div>`;
    }).join('') : `<p class="sub" style="padding:12px 0;">尚未儲存簽署人（批核時亦可直接手寫並勾選「記住此簽名」）。</p>`;

    app.innerHTML = `
      <div class="card card-head card-head-admin">
        <h1>管理員簽名與雲端設定</h1>
        <p class="sub">原始簽名只儲存在這部電腦的瀏覽器內；啟用 Google Apps Script 後，承辦商與管理員之間可<strong>免匯入跨裝置自動同步</strong>，批核後並自動存 PDF 副本至你的 Google Drive。</p>
      </div>

      <div class="card">
        <div class="row-between" style="margin-bottom:10px;">
          <h2 style="margin:0;">Google Drive 自動存檔與跨裝置同步</h2>
          <div class="row">
            <span class="chip ${driveCfg.url ? 'chip-ok' : 'chip-warn'}">${driveCfg.url ? '已設定網址' : '尚未設定'}</span>
            <span class="chip">${esc(srcLabel)}</span>
          </div>
        </div>
        <p class="sub" style="margin-bottom:12px;">
          部署 <code>Code.gs</code> 後，承辦商填寫／提交會自動同步到管理員審批中心（免傳連結、免匯入），管理員批核後自動把已簽署 3 頁 PDF 存進你的 Google Drive 資料夾。
        </p>

        <div class="field">
          <label class="label" for="driveUrlInput">Apps Script Web App URL</label>
          <input class="input input-box" id="driveUrlInput" value="${esc(driveCfg.url)}" placeholder="https://script.google.com/macros/s/.../exec" />
        </div>
        <div class="field">
          <label class="label" for="driveSecretInput">上傳密鑰 (Secret)</label>
          <input class="input input-box" id="driveSecretInput" value="${esc(driveCfg.secret)}" placeholder="pump-room-upload-2026" />
        </div>

        <div id="driveTestResult" class="drive-status hidden"></div>

        <div class="row" style="margin-bottom:10px;">
          <button type="button" class="btn btn-dark btn-sm" id="btnDriveSaveTest">儲存並測試連線</button>
          ${folderUrl ? `<a class="btn btn-sm btn-drive" id="btnOpenDriveFolder" href="${esc(folderUrl)}" target="_blank" rel="noopener">開啟 Google Drive 資料夾</a>` : ''}
          <button type="button" class="btn btn-sm" id="btnDriveReset">重設為 config.js 預設</button>
        </div>

        <details class="drive-guide">
          <summary>查看一次性的 Google Apps Script（Code.gs）部署教學（3 步驟）</summary>
          <ol>
            <li>前往 <a href="https://script.google.com/" target="_blank" rel="noopener">script.google.com</a> 建立新專案，將專案根目錄的 <code>Code.gs</code> 完整貼上並儲存。</li>
            <li>按右上角「<strong>部署 → 新增部署</strong>」，類型選「<strong>網頁應用程式</strong>」；執行身分選「<strong>我</strong>」，誰可以存取選「<strong>所有人（Anyone）</strong>」。</li>
            <li>複製部署完成的 <code>.../exec</code> 網址，貼到上方欄位按「儲存並測試連線」；如需讓全部裝置共用，同步填入 repo 的 <code>config.js</code> 即可。</li>
          </ol>
        </details>
      </div>

      <div class="card">
        <div class="row-between" style="margin-bottom:12px;">
          <h2 style="margin:0;">授權簽署人列表</h2>
          <button type="button" class="btn btn-dark btn-sm" id="btnAddReviewer">＋ 新增簽署人</button>
        </div>
        ${listHTML}
      </div>

      <div class="card">
        <h2>簽名設定備份</h2>
        <div class="banner banner-warn">警告：備份 JSON 檔案<strong>內含管理員簽名圖片</strong>，請妥善保管，切勿上傳至公開 GitHub 儲存庫。</div>
        <div class="row">
          <button type="button" class="btn btn-sm" id="btnExportAdmin">匯出簽名設定備份</button>
          <button type="button" class="btn btn-sm" id="btnImportAdmin">還原簽名設定備份</button>
        </div>
      </div>
    `;

    document.getElementById('btnDriveSaveTest').addEventListener('click', async () => {
      const urlVal = document.getElementById('driveUrlInput').value.trim();
      const secretVal = document.getElementById('driveSecretInput').value.trim() || 'pump-room-upload-2026';
      const resBox = document.getElementById('driveTestResult');
      resBox.className = 'drive-status busy';
      resBox.classList.remove('hidden');
      resBox.textContent = '正在測試連線...';

      if (!urlVal) {
        resBox.className = 'drive-status err';
        resBox.textContent = '請先貼上 Apps Script Web App URL（.../exec）。';
        return;
      }

      DS.saveLocalConfig({ url: urlVal, secret: secretVal, folderUrl: '' });
      const info = await DS.checkInfo();
      if (!info.ok) {
        resBox.className = 'drive-status err';
        resBox.textContent = '連線失敗：' + (info.error || '未知錯誤');
        return;
      }
      if (info.mode === 'pump-room') {
        DS.saveLocalConfig({ url: urlVal, secret: secretVal, folderUrl: info.folderUrl || '' });
        const ver = Number(info.raw?.version || 1);
        const syncNote = ver >= 2
          ? `（專案 ${info.raw?.projectCount ?? 0} 個 · PDF 存檔 ${info.archiveCount || 0} 份，已啟用跨裝置即時同步）`
          : `（PDF 存檔 ${info.archiveCount || 0} 份；提示：請貼上最新 Code.gs v2 並重新部署以啟用跨裝置同步）`;
        resBox.className = 'drive-status ok';
        resBox.innerHTML = `連線成功！${esc(syncNote)}${info.folderUrl ? ` <a href="${esc(info.folderUrl)}" target="_blank" rel="noopener" style="font-weight:700;">開啟資料夾 →</a>` : ''}`;
        S.toast('Google Drive 連線成功');
      } else if (info.mode === 'ts8-legacy') {
        resBox.className = 'drive-status warn';
        resBox.textContent = '已連上舊版 TS8 端點；請部署本專案的 Code.gs 以啟用跨裝置同步與自動存檔清單。';
      } else {
        resBox.className = 'drive-status warn';
        resBox.textContent = '已收到回應，但未識別為 pump-room-drive 端點，請確認部署的是本專案的 Code.gs。';
      }
    });

    document.getElementById('btnDriveReset').addEventListener('click', () => {
      DS.clearLocalConfig();
      S.toast('已重設為 config.js 預設設定');
      renderSettings();
    });

    document.getElementById('btnAddReviewer').addEventListener('click', () => openReviewerModal(null));
    app.querySelectorAll('[data-edit-rv]').forEach(btn => {
      btn.addEventListener('click', () => openReviewerModal(btn.dataset.editRv));
    });
    app.querySelectorAll('[data-del-rv]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!confirm('確定刪除此簽署人？')) return;
        AS.deleteReviewer(btn.dataset.delRv);
        S.toast('已刪除簽署人');
        renderSettings();
      });
    });

    document.getElementById('btnExportAdmin').addEventListener('click', () => {
      const d = S.todayISO();
      S.download(JSON.stringify(AS.load(), null, 2), `pump-room-signatures-${d}.json`, 'application/json');
    });
    document.getElementById('btnImportAdmin').addEventListener('click', () => {
      document.getElementById('adminBackupFile').click();
    });
  }

  function openReviewerModal(rvId) {
    const data = AS.load();
    const existing = rvId ? AS.getReviewer(data, rvId) : null;
    const defName = existing ? existing.name : 'Chu Hiu Lung/OR KA HO';
    const defOrg = existing ? existing.org : '香港理工大學職員';

    modalRoot.innerHTML = `
      <div class="modal-bg" id="rvBg">
        <div class="modal" role="dialog" aria-modal="true">
          <h2>${existing ? '編輯簽署人' : '新增授權簽署人'}</h2>
          <div class="field">
            <label class="label">姓名<span class="req">*</span></label>
            <input class="input input-box" id="rvName" value="${esc(defName)}" />
          </div>
          <div class="field">
            <label class="label">單位</label>
            <input class="input input-box" id="rvOrg" value="${esc(defOrg)}" />
          </div>
          <div class="field">
            <div class="row-between" style="margin-bottom:6px;">
              <label class="label" style="margin:0;">簽名（直接手寫或上傳圖片）</label>
              <div class="row">
                <label class="btn btn-sm" style="cursor:pointer;">上傳圖片<input type="file" id="rvUploadImg" accept="image/*" hidden /></label>
                <button type="button" class="btn btn-sm btn-text" id="rvClear">清除</button>
              </div>
            </div>
            <div id="rvSignBox"></div>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" id="rvCancel">取消</button>
            <button type="button" class="btn btn-dark" id="rvSave">儲存簽署人</button>
          </div>
        </div>
      </div>`;

    const pad = Sign.mount(document.getElementById('rvSignBox'), { placeholder: '在此處手寫簽名' });
    if (existing?.sign) pad.setValue(existing.sign);

    document.getElementById('rvClear').addEventListener('click', () => pad.clear());
    document.getElementById('rvUploadImg').addEventListener('change', async e => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const sig = await Sign.fromFile(file);
        pad.setValue(sig);
        S.toast('已載入簽名圖片');
      } catch (err) {
        alert(err.message || '圖片載入失敗');
      }
      e.target.value = '';
    });

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('rvCancel').addEventListener('click', close);
    document.getElementById('rvBg').addEventListener('click', e => { if (e.target.id === 'rvBg') close(); });

    document.getElementById('rvSave').addEventListener('click', () => {
      const name = document.getElementById('rvName').value.trim();
      const org = document.getElementById('rvOrg').value.trim() || '香港理工大學職員';
      const sign = pad.getValue();
      if (!name) return alert('請填寫姓名');
      if (!sign) return alert('請先手寫簽名或上傳簽名圖片');
      if (existing) {
        AS.updateReviewer(existing.id, { name, org, sign });
        S.toast('已更新簽署人');
      } else {
        AS.addReviewer({ name, org, sign });
        S.toast('已新增簽署人');
      }
      close();
      renderSettings();
    });
  }

  document.getElementById('adminBackupFile').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!parsed || typeof parsed !== 'object') throw new Error('格式不正確');
        const cur = AS.load();
        AS.save({
          settings: parsed.settings || cur.settings,
          reviewers: Array.isArray(parsed.reviewers) ? parsed.reviewers : cur.reviewers
        });
        S.toast('已還原簽名設定');
        renderSettings();
      } catch (err) {
        alert('備份檔案格式不正確');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  init();
})();
