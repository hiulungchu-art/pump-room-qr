/**
 * 三頁 A4 橫向 PDF 報表頁（支援承辦商專案預覽 ?project=ID 與管理員已簽署列印 ?project=ID&view=admin）
 * 重要：管理員簽名僅在 view=admin 且已解鎖、且專案已批核時顯示於報表
 */
(() => {
  const CFG = window.PUMP_ROOM_CONFIG;
  const S = window.Store;
  const AS = window.AdminStore;
  const Sign = window.Sign;
  const esc = S.escapeHtml;

  const params = new URLSearchParams(location.search);
  const projectParam = params.get('project') || params.get('round');
  const isAdminView = params.get('view') === 'admin';

  const backLink = document.getElementById('backLink');
  const projTitleLabel = document.getElementById('projTitleLabel');
  const projStatusBadge = document.getElementById('projStatusBadge');
  const statusNotice = document.getElementById('statusNotice');
  const sheetsStack = document.getElementById('sheetsStack');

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
      notices.push(`<div class="banner banner-ok">此專案已由管理員批核。已簽署 PDF 報表請由管理員端列印提供。</div>`);
    }
    if (stats.done === 0) {
      notices.push(`<div class="banner banner-warn">此專案目前尚未有任何泵房記錄。</div>`);
    }
    statusNotice.innerHTML = notices.join('');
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

  function buildReadingsHTML(room, entry) {
    if (room.readingMode === 'check') {
      const ck = entry?.readingCheck || '';
      const note = entry?.readingNote ? `<span style="margin-left:18px;">${esc(entry.readingNote)}</span>` : '';
      return `<div class="pdf-reading-check-only">${esc(ck)}${note}</div>`;
    }

    const gauges = room.gauges || [];
    const n = gauges.length;
    if (n === 0) return '';

    const hasCustom = gauges.some(g => typeof g.widthPct === 'number');
    let widths = [];
    let filler = 0;

    if (hasCustom) {
      widths = gauges.map(g => g.widthPct);
    } else if (n >= 4) {
      widths = gauges.map(() => 100 / n);
    } else {
      widths = gauges.map(() => 25);
      filler = 100 - 25 * n;
    }

    const cols = widths.map(w => `<col style="width:${w}%" />`).join('') +
      (filler > 0 ? `<col style="width:${filler}%" />` : '');

    const topCells = gauges.map((g, i) => {
      const lastFull = filler === 0 && i === n - 1;
      return `<td class="pdf-gauge-label-cell${lastFull ? ' last-col-full' : ''}">${esc(g.label)}</td>`;
    }).join('');

    const fillerTd = filler > 0
      ? `<td rowspan="2" class="pdf-reading-note-cell">${esc(entry?.readingNote || '')}</td>`
      : '';

    const botCells = gauges.map((g, i) => {
      const lastFull = filler === 0 && i === n - 1;
      const val = entry?.readings?.[i] ?? '';
      return `
        <td class="pdf-gauge-val-cell${lastFull ? ' last-col-full' : ''}">
          <div class="pdf-gauge-val-inner${g.hasDN ? ' has-dn' : ''}">
            ${g.hasDN ? '<span class="pdf-dn-text">DN</span>' : ''}
            <span class="pdf-val-num">${esc(val)}</span>
          </div>
        </td>`;
    }).join('');

    return `
      <table class="pdf-gauge-subtable">
        <colgroup>${cols}</colgroup>
        <tr>${topCells}${fillerTd}</tr>
        <tr>${botCells}</tr>
      </table>`;
  }

  function buildFooterData() {
    const company = project.contractorOrg || S.DEFAULT_CONTRACTOR;
    const repName = project.submission?.name || project.inspector || '';
    const repSignUrl = Sign.toDataURL(project.submission?.sign);

    const st = currentStatus();
    let recvOrg = S.DEFAULT_RECV_ORG;
    let recvName = S.DEFAULT_RECV_NAME;
    let recvSignHTML = '';

    if (isAdminView && st === 'approved' && project.approval) {
      recvOrg = project.approval.reviewerOrg || S.DEFAULT_RECV_ORG;
      recvName = project.approval.reviewerName || S.DEFAULT_RECV_NAME;
      const imgUrl = Sign.toDataURL(adminReviewerSign);
      if (imgUrl) {
        recvSignHTML = `<img class="pdf-sign-img" src="${imgUrl}" alt="Reviewer Signature" />`;
      }
    } else if (!isAdminView && st === 'approved' && project.review) {
      recvOrg = project.review.reviewerOrg || S.DEFAULT_RECV_ORG;
      recvName = project.review.reviewer || S.DEFAULT_RECV_NAME;
      const dStr = S.fmtDateShort(project.review.at);
      recvSignHTML = `<span style="position:absolute;left:calc(100% + 10px);bottom:1px;font-size:6.8pt;color:#166534;white-space:nowrap;">已批核 ${esc(dStr)}</span>`;
    }

    return {
      company,
      repName,
      repSignHTML: repSignUrl ? `<img class="pdf-sign-img" src="${repSignUrl}" alt="Contractor Signature" />` : '',
      recvOrg,
      recvName,
      recvSignHTML
    };
  }

  function buildSheetHTML(pageCfg, interactiveLinks) {
    const dates = S.derivePageDates(project);
    const pd = dates[pageCfg.pageNo] || { month: '', day: '' };
    const year = project.year || String((project.createdDate || S.todayISO()).slice(0, 4));
    const ft = buildFooterData();

    // Phase 垂直合併 rowspan
    const spans = {};
    pageCfg.rooms.forEach((room, i) => {
      const grp = room.phaseGroup;
      if (i === 0 || pageCfg.rooms[i - 1].phaseGroup !== grp) {
        let c = 1;
        while (i + c < pageCfg.rooms.length && pageCfg.rooms[i + c].phaseGroup === grp) c++;
        spans[room.id] = c;
      } else {
        spans[room.id] = 0;
      }
    });

    const rows = pageCfg.rooms.map(room => {
      const entry = project.entries[room.id];
      const phaseTd = spans[room.id] > 0
        ? `<td class="pdf-cell-phase" rowspan="${spans[room.id]}">${esc(room.phase)}</td>`
        : '';

      const idxInner = interactiveLinks
        ? `<a href="form.html?room=${room.id}&project=${encodeURIComponent(project.id)}" title="點擊修改 #${room.id} ${esc(room.roomNo)}">${room.id}</a>`
        : String(room.id);

      const roomBot = room.fullBottomLine
        ? `<div class="pdf-room-bot"><span>${esc(room.floor)}</span></div>`
        : `<div class="pdf-room-bot"><span class="pdf-room-floor">${esc(room.floor)}</span><span class="${room.roomTypeUnderline ? 'pdf-room-type-ul' : ''}">${esc(room.roomType)}</span></div>`;

      const unitInner = room.unitLines.length
        ? room.unitLines.map(u => `<div>${u ? esc(u) : '&nbsp;'}</div>`).join('')
        : '';

      const checksTds = CFG.CHECK_COLUMNS.map((col, idx) => {
        const val = entry?.checks?.[idx] ?? '';
        const qtyVal = col.hasQty ? (entry?.qty?.[col.key] || '') : '';
        const issueCls = S.isIssue(val) ? ' pdf-check-issue' : '';
        return `
          <td class="pdf-cell-check${issueCls}">
            ${qtyVal ? `<span class="pdf-check-qty">${esc(qtyVal)}</span>` : ''}
            <span>${esc(val)}</span>
          </td>`;
      }).join('');

      return `
        <tr class="pdf-data-row">
          <td class="pdf-cell-idx">${idxInner}</td>
          ${phaseTd}
          <td class="pdf-cell-room">
            <div class="pdf-room-top">
              <span class="pdf-room-code">${esc(room.roomNo)}</span>
              <span>${esc(room.system)}</span>
            </div>
            ${roomBot}
          </td>
          <td class="pdf-cell-time">${esc(entry?.time || '')}</td>
          <td class="pdf-cell-unit">${unitInner}</td>
          <td class="pdf-cell-readings">${buildReadingsHTML(room, entry)}</td>
          ${checksTds}
          <td class="pdf-cell-remark">${esc(entry?.remark || '')}</td>
        </tr>`;
    }).join('');

    return `
      <section class="pdf-sheet pdf-sheet-p${pageCfg.pageNo}">
        <table class="pdf-main-table">
          <colgroup>
            <col style="width: 2.0%" />
            <col style="width: 3.5%" />
            <col style="width: 15.3%" />
            <col style="width: 4.5%" />
            <col style="width: 2.2%" />
            <col style="width: 33.7%" />
            <col style="width: 4.8%" />
            <col style="width: 4.3%" />
            <col style="width: 2.9%" />
            <col style="width: 3.3%" />
            <col style="width: 2.7%" />
            <col style="width: 2.5%" />
            <col style="width: 3.4%" />
            <col style="width: 8.5%" />
            <col style="width: 6.4%" />
          </colgroup>
          <thead>
            <tr>
              <td colspan="6" class="pdf-title-cell">
                <div class="pdf-company-line">${esc(ft.company)}</div>
                <div class="pdf-doc-title-line">
                  <span class="pdf-title-zh">香港理工大學 ${esc(year)} 年消防系統巡查泵房記錄</span><span class="pdf-title-en">Fire Protection System Pump House Inspection Record</span>
                </div>
                <div class="pdf-subtitle-note">備註:檢查下列項目</div>
              </td>
              <td colspan="9" class="pdf-legend-cell">
                <table class="pdf-legend-table">
                  <tr>
                    <td>L - Lost 遺失要補回</td>
                    <td>R - need to Repair 要維修</td>
                  </tr>
                  <tr>
                    <td>X - need to replace 要更換</td>
                    <td>S - Suggest to add 建議加</td>
                  </tr>
                  <tr>
                    <td>DN - Downstream 下游</td>
                    <td>✓, OK - in good condition 良好</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr class="pdf-colhead-row">
              <td colspan="3" class="pdf-th-loc">
                <div>${esc(pageCfg.areaLabel)}</div>
                <div class="pdf-th-loc-sub"><span>Phase</span><span>Room No.</span></div>
              </td>
              <td class="pdf-th-time">時間<br>Time</td>
              <td class="pdf-th-unit">Unit</td>
              <td class="pdf-th-date">
                <div class="pdf-date-flex">
                  <div class="pdf-date-group">
                    <span>月份:</span>
                    <span class="pdf-date-bracket">( <span class="pdf-date-val">${esc(pd.month)}</span> )</span>
                  </div>
                  <div class="pdf-date-group">
                    <span>日期:</span>
                    <span class="pdf-date-bracket">( <span class="pdf-date-val">${esc(pd.day)}</span> )</span>
                  </div>
                </div>
              </td>
              <td class="pdf-th-check">E 氣燈(電池)<br>數量/Check</td>
              <td class="pdf-th-check">N 燈<br>數量/Check</td>
              <td class="pdf-th-check">
                <div class="pdf-th-check-split">
                  <span>通風</span>
                  <span class="pdf-th-check-sub">系統</span>
                </div>
              </td>
              <td class="pdf-th-check">滅火筒</td>
              <td class="pdf-th-check">
                <div class="pdf-th-check-split">
                  <span>去水</span>
                  <span class="pdf-th-check-sub">良好</span>
                </div>
              </td>
              <td class="pdf-th-check">門</td>
              <td class="pdf-th-check">無棄置<br>雜物</td>
              <td class="pdf-th-check">房内消防裝置<br>電源及封條狀態</td>
              <td class="pdf-th-check">其他</td>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>

        <footer class="pdf-footer">
          <div class="pdf-footer-col pdf-footer-left">
            <div class="pdf-footer-row">
              <span class="pdf-footer-label">Reported by:</span>
              <span class="pdf-footer-org">${esc(ft.company)}</span>
            </div>
            <div class="pdf-footer-row">
              <span class="pdf-footer-label"></span>
              <span class="pdf-footer-sign-line">
                <span>${esc(ft.repName)}</span>
                ${ft.repSignHTML}
              </span>
            </div>
          </div>

          <div class="pdf-footer-col pdf-footer-mid">
            <div class="pdf-footer-row">
              <span class="pdf-footer-label">Received by:</span>
              <span>${esc(ft.recvOrg)}</span>
            </div>
            <div class="pdf-footer-row">
              <span class="pdf-footer-label" style="text-align:right;padding-right:6px;">Sign :</span>
              <span class="pdf-footer-sign-line" style="min-width: 175px;">
                <span>${esc(ft.recvName)}</span>
                ${ft.recvSignHTML}
              </span>
            </div>
          </div>

          <div class="pdf-footer-col pdf-footer-right">
            <span>${pageCfg.pageNo} of 3</span>
          </div>
        </footer>
      </section>`;
  }

  function renderSheets() {
    const allowLinks = !isAdminView && !isSampleTemp;
    sheetsStack.innerHTML = CFG.PAGES.map(p => buildSheetHTML(p, allowLinks)).join('\n');
    syncHeaderAndNotices();
  }

  function downloadStandaloneHtml() {
    const sheets = CFG.PAGES.map(p => buildSheetHTML(p, false)).join('\n');
    const title = `${project.name} 消防系統巡查泵房記錄`;
    const css = `
      *,*::before,*::after{box-sizing:border-box}
      body{margin:0;background:#e5e7eb;font-family:"Times New Roman","PMingLiU","MingLiU",serif}
      .bar{position:sticky;top:0;background:#fff;border-bottom:1px solid #dadce0;padding:8px 16px;display:flex;justify-content:space-between;align-items:center;font-family:"Segoe UI","Microsoft JhengHei",sans-serif}
      .bar button{background:#c62828;color:#fff;border:none;border-radius:6px;padding:7px 14px;font-weight:600;cursor:pointer}
      .stage{padding:16px;display:flex;flex-direction:column;align-items:center;gap:20px;overflow-x:auto}
      .pdf-sheet{width:287mm;height:199mm;background:#fff;color:#000;padding:2mm 2mm 1.5mm;box-shadow:0 3px 16px rgba(0,0,0,.16);display:flex;flex-direction:column;justify-content:space-between;page-break-after:always;break-after:page;overflow:hidden;flex-shrink:0}
      .pdf-sheet:last-child{page-break-after:auto;break-after:auto}
      .pdf-main-table{width:100%;height:calc(100% - 13.5mm);border-collapse:collapse;table-layout:fixed;border:2px solid #000;color:#000}
      .pdf-main-table td{border:1px solid #000;padding:0;vertical-align:middle;overflow:hidden}
      .pdf-title-cell{border-bottom:1.5px solid #000!important;border-right:1.5px solid #000!important;padding:2.5px 6px 2px 10px!important;vertical-align:top!important;text-align:left}
      .pdf-company-line,.pdf-doc-title-line{font-size:9.5pt;font-weight:700;line-height:1.25}
      .pdf-doc-title-line{margin-top:1px;white-space:nowrap}
      .pdf-title-zh{display:inline-block;border-bottom:1.2px solid #000;line-height:1.15;font-weight:800}
      .pdf-title-en{font-weight:700;margin-left:4px}
      .pdf-subtitle-note{font-size:8.5pt;text-align:center;margin-top:2px;padding-left:48px}
      .pdf-legend-cell{border-bottom:1.5px solid #000!important;padding:2px 6px!important}
      .pdf-legend-table{width:100%;border-collapse:collapse}
      .pdf-legend-table td{border:none!important;font-size:8pt;line-height:1.32;padding:.5px 3px;white-space:nowrap}
      .pdf-colhead-row td{border-bottom:1.8px solid #000!important;text-align:center;font-weight:700;line-height:1.15;padding:1.5px 1px!important}
      .pdf-th-loc{font-size:8.5pt;padding:1.5px 4px!important}
      .pdf-th-loc-sub{display:flex;justify-content:space-between;font-size:7.5pt;margin-top:2px;padding:0 36px 0 20px}
      .pdf-th-time{font-size:8pt;font-weight:400!important}
      .pdf-th-unit{font-size:6.5pt;font-weight:400!important;vertical-align:top!important;padding-top:2px!important}
      .pdf-th-date{border-left:1.5px solid #000!important;border-right:1.5px solid #000!important;font-size:9pt;padding:2px 10px!important}
      .pdf-date-flex{display:flex;justify-content:space-around}
      .pdf-date-group{display:flex;flex-direction:column;align-items:center}
      .pdf-date-bracket{font-size:9.5pt;font-weight:700}
      .pdf-date-val{display:inline-block;min-width:24px;text-align:center}
      .pdf-th-check{font-size:6.2pt;font-weight:400!important;line-height:1.15}
      .pdf-th-check-split{display:flex;flex-direction:column;justify-content:space-between;height:100%;min-height:22px}
      .pdf-th-check-sub{border-top:1px solid #000;margin:2px -1px -1.5px;padding-top:1px;font-size:6.2pt}
      .pdf-data-row td{border-top:1.2px solid #000;border-bottom:1.2px solid #000}
      .pdf-cell-idx,.pdf-cell-phase{text-align:center;font-size:8pt;font-weight:700}
      .pdf-cell-phase{line-height:1.12;white-space:pre-line;padding:0 1px!important}
      .pdf-cell-room{padding:1px 4px!important;text-align:left}
      .pdf-room-top,.pdf-room-bot{display:flex;align-items:baseline;gap:6px;line-height:1.16;white-space:nowrap;font-weight:700}
      .pdf-room-top{font-size:8.2pt;margin-bottom:1px}
      .pdf-room-bot{font-size:7.8pt}
      .pdf-room-code{min-width:52px;display:inline-block}
      .pdf-room-floor{min-width:48px;display:inline-block}
      .pdf-room-type-ul{text-decoration:underline;text-underline-offset:1.5px}
      .pdf-cell-time{text-align:center;font-size:8.5pt;font-weight:700}
      .pdf-cell-unit{text-align:center;font-size:6.5pt;line-height:1.25;border-right:1.5px solid #000!important}
      .pdf-cell-readings{border-left:1.5px solid #000!important;border-right:1.5px solid #000!important;vertical-align:stretch!important;height:1px}
      .pdf-gauge-subtable{width:100%;height:100%;border-collapse:collapse;table-layout:fixed}
      .pdf-gauge-subtable td{border:none;padding:0 3px;line-height:1.12}
      .pdf-gauge-label-cell{border-right:1px solid #000!important;border-bottom:1px solid #000!important;font-size:7.5pt;font-weight:700;text-align:left;padding:.5px 3px!important;white-space:nowrap}
      .pdf-gauge-val-cell{border-right:1px solid #000!important;font-size:8.5pt;font-weight:700;padding:.5px 5px .5px 4px!important;white-space:nowrap}
      .pdf-gauge-subtable td.last-col-full{border-right:none!important}
      .pdf-gauge-val-inner{display:flex;align-items:center;justify-content:flex-end}
      .pdf-gauge-val-inner.has-dn{justify-content:space-between}
      .pdf-dn-text{font-size:7.8pt;font-weight:700;margin-left:4px}
      .pdf-val-num{font-size:8.5pt;font-weight:700;margin-right:2px}
      .pdf-reading-note-cell{border:none!important;text-align:center;vertical-align:top!important;padding-top:2px!important;font-size:9pt}
      .pdf-reading-check-only{padding-left:11%;padding-top:4px;text-align:left;font-size:9pt}
      .pdf-cell-check{text-align:center;font-size:8.5pt;line-height:1.05;padding:0 1px!important}
      .pdf-check-qty{display:block;font-size:7.2pt;line-height:1;margin-bottom:1px}
      .pdf-check-issue{font-weight:800}
      .pdf-cell-remark{text-align:left;vertical-align:top!important;padding:2px 3px!important;font-size:8pt;line-height:1.15;word-break:break-word}
      .pdf-sheet-p1 .pdf-room-top{font-size:7.8pt}.pdf-sheet-p1 .pdf-room-bot{font-size:7.4pt}
      .pdf-sheet-p1 .pdf-gauge-label-cell{font-size:7.2pt}
      .pdf-sheet-p1 .pdf-gauge-val-cell,.pdf-sheet-p1 .pdf-val-num,.pdf-sheet-p1 .pdf-cell-time{font-size:8.2pt}
      .pdf-footer{height:12.5mm;display:flex;justify-content:space-between;padding:1.5mm 3mm 0;font-size:8.5pt}
      .pdf-footer-col{display:flex;flex-direction:column;justify-content:space-between;height:100%}
      .pdf-footer-left{width:42%}.pdf-footer-mid{width:46%}.pdf-footer-right{width:12%;text-align:right;justify-content:flex-end;padding-bottom:1mm}
      .pdf-footer-row{display:flex;align-items:flex-end;gap:10px}
      .pdf-footer-label{min-width:68px}.pdf-footer-org{font-weight:700}
      .pdf-footer-sign-line{display:inline-flex;align-items:flex-end;position:relative;min-width:145px;border-bottom:1px solid #000;padding:0 8px 1px 16px;height:18px}
      .pdf-sign-img{position:absolute;left:calc(100% + 10px);bottom:-4px;max-height:28px;max-width:90px;object-fit:contain}
      @page{size:A4 landscape;margin:5mm}
      @media print{body{background:#fff!important}.bar{display:none!important}.stage{padding:0!important;gap:0!important;display:block!important}.pdf-sheet{width:287mm!important;height:199mm!important;box-shadow:none!important;margin:0!important}}
    `;
    const html = `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="UTF-8"><title>${esc(title)}</title><style>${css}</style></head><body><div class="bar"><strong>${esc(title)}</strong><button onclick="window.print()">列印 / 另存為 PDF (A4 橫向)</button></div><div class="stage">${sheets}</div></body></html>`;
    const safe = title.replace(/[\\/:*?"<>|]+/g, '_').trim();
    S.download(html, `${safe}.html`, 'text/html;charset=utf-8');
    S.toast(`已下載 ${safe}.html`);
  }

  // 事件
  const settingsCard = document.getElementById('settingsCard');
  document.getElementById('btnToggleSettings').addEventListener('click', () => settingsCard.classList.toggle('hidden'));
  document.getElementById('btnCloseSettings').addEventListener('click', () => settingsCard.classList.add('hidden'));
  document.getElementById('btnPrintPdf').addEventListener('click', () => window.print());
  document.getElementById('btnDownloadHtml').addEventListener('click', downloadStandaloneHtml);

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
