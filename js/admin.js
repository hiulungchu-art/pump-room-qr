/**
 * 管理員審批界面：PIN 鎖定、收件匣、逐房審批備註、退回修改、批核並自動簽署、簽署人與簽名管理
 * 重要：管理員簽名只存於管理員本機瀏覽器 localStorage，絕不放進任何回傳連結
 */
(() => {
  const CFG = window.PUMP_ROOM_CONFIG;
  const S = window.Store;
  const AS = window.AdminStore;
  const Share = window.Share;
  const Sign = window.Sign;
  const esc = S.escapeHtml;

  const app = document.getElementById('app');
  const modalRoot = document.getElementById('modalRoot');
  const navEl = document.getElementById('adminNav');

  const ISSUE_MEANING = {
    L: '遺失要補回',
    R: '要維修',
    X: '要更換',
    S: '建議加'
  };

  const params = new URLSearchParams(location.search);
  let pendingHashPayload = null;
  let inboxFilter = 'pending'; // 'pending' | 'returned' | 'approved' | 'all'
  let reviewId = params.get('review');
  let activeView = params.get('view') === 'settings' ? 'settings' : (reviewId ? 'review' : 'inbox');

  async function init() {
    if (location.hash && location.hash.includes('#p=')) {
      try {
        pendingHashPayload = await Share.decode(location.hash);
      } catch (e) {
        S.toast('無法讀取連結資料：' + (e.message || ''), true);
      }
      history.replaceState(null, '', location.pathname + location.search);
    }

    if (!AS.isUnlocked()) {
      renderLockScreen();
      return;
    }

    await afterUnlock();
  }

  async function afterUnlock() {
    if (pendingHashPayload) {
      const payload = pendingHashPayload;
      pendingHashPayload = null;
      handleIncomingPayload(payload);
      return;
    }
    renderNav();
    if (activeView === 'settings') renderSettings();
    else if (activeView === 'review' && reviewId) renderReview(reviewId);
    else renderInbox();
  }

  function renderNav() {
    navEl.innerHTML = `
      <a class="btn btn-sm ${activeView === 'inbox' ? 'btn-dark' : ''}" href="admin.html">收件匣</a>
      <a class="btn btn-sm ${activeView === 'settings' ? 'btn-dark' : ''}" href="admin.html?view=settings">簽名與設定</a>
      <a class="btn btn-sm" href="index.html">承辦商主頁</a>
      <button type="button" class="btn btn-sm btn-text" id="btnAdminLogout">登出</button>
    `;
    document.getElementById('btnAdminLogout').addEventListener('click', () => {
      AS.lock();
      location.href = 'admin.html';
    });
  }

  // ==================== PIN 鎖定與首次設定畫面 ====================
  function renderLockScreen() {
    navEl.innerHTML = `<a class="btn btn-sm" href="index.html">承辦商主頁</a>`;
    const data = AS.load();
    const isSetup = !data.pinHash;

    app.innerHTML = `
      <div style="max-width:440px;margin:24px auto;">
        <div class="card card-head card-head-admin">
          <h1>${isSetup ? '首次使用：設定管理員 PIN' : '管理員登入'}</h1>
          <p class="sub">
            ${isSetup
              ? '請設定一組 4–8 位數字 PIN 碼，用於保護本機的管理員簽名與審批介面。'
              : '請輸入管理員 PIN 碼以檢視及審批巡查記錄（解鎖後 12 小時內免再輸入）。'}
          </p>
          ${pendingHashPayload ? `<div class="banner banner-info" style="margin-top:12px;">已偵測到承辦商提交的專案，解鎖後將自動匯入審批。</div>` : ''}

          <form id="pinForm" style="margin-top:16px;">
            <div class="field">
              <label class="label" for="pinInput">PIN 碼（4–8 位數字）</label>
              <input class="input input-box" id="pinInput" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="off" required />
            </div>
            ${isSetup ? `
              <div class="field">
                <label class="label" for="pinConfirm">再次輸入 PIN 碼</label>
                <input class="input input-box" id="pinConfirm" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="off" required />
              </div>` : ''}
            <div id="pinErr" class="banner banner-bad hidden"></div>
            <button type="submit" class="btn btn-dark btn-block">${isSetup ? '設定 PIN 並進入' : '解鎖管理員介面'}</button>
          </form>

          <p class="sub" style="margin-top:14px;font-size:12px;">
            提醒：本網站為純靜態網頁，PIN 碼僅作前端使用門檻，並非伺服器級安全驗證。簽名只保存在這部電腦的瀏覽器內。
          </p>
        </div>
      </div>`;

    document.getElementById('pinInput').focus();
    document.getElementById('pinForm').addEventListener('submit', async e => {
      e.preventDefault();
      const errEl = document.getElementById('pinErr');
      errEl.classList.add('hidden');
      const pin = document.getElementById('pinInput').value.trim();
      if (!/^\d{4,8}$/.test(pin)) {
        errEl.textContent = 'PIN 碼必須為 4 至 8 位數字。';
        errEl.classList.remove('hidden');
        return;
      }

      if (isSetup) {
        const pin2 = document.getElementById('pinConfirm').value.trim();
        if (pin !== pin2) {
          errEl.textContent = '兩次輸入的 PIN 碼不一致。';
          errEl.classList.remove('hidden');
          return;
        }
        await AS.setPin(pin);
        AS.unlock();
        S.toast('已設定管理員 PIN');
        await afterUnlock();
      } else {
        const ok = await AS.checkPin(pin);
        if (!ok) {
          errEl.textContent = 'PIN 碼不正確，請再試一次。';
          errEl.classList.remove('hidden');
          document.getElementById('pinInput').select();
          return;
        }
        AS.unlock();
        await afterUnlock();
      }
    });
  }

  // ==================== 處理匯入提交 ====================
  function handleIncomingPayload(payload) {
    try {
      const src = payload && payload.project ? payload.project : payload;
      if (!src || !src.id || !src.entries) {
        throw new Error('找不到專案資料');
      }
      const existing = AS.getProject(AS.load(), src.id);
      if (existing && existing.adminStatus === 'approved') {
        if (!confirm(`專案「${existing.name}」目前已批核。要以承辦商新提交的資料覆蓋並重新進入待審批狀態嗎？`)) {
          renderNav();
          renderInbox();
          return;
        }
      }
      const res = AS.importSubmission(payload);
      S.toast(`已收到「${res.project.name}」的提交`);
      reviewId = res.project.id;
      activeView = 'review';
      history.replaceState(null, '', `admin.html?review=${encodeURIComponent(reviewId)}`);
      renderNav();
      renderReview(reviewId);
    } catch (e) {
      alert('匯入失敗：' + (e.message || '格式不正確'));
      renderNav();
      renderInbox();
    }
  }

  // ==================== 收件匣 ====================
  function renderInbox() {
    const data = AS.load();
    const counts = {
      all: data.projects.length,
      pending: data.projects.filter(p => p.adminStatus === 'pending').length,
      returned: data.projects.filter(p => p.adminStatus === 'returned').length,
      approved: data.projects.filter(p => p.adminStatus === 'approved').length
    };

    const filtered = data.projects
      .filter(p => inboxFilter === 'all' || p.adminStatus === inboxFilter)
      .sort((a, b) => String(b.receivedAt || '').localeCompare(String(a.receivedAt || '')));

    const cardsHTML = filtered.length ? filtered.map(p => {
      const st = S.projectStats(p);
      const statusTxt = S.statusLabel(p.adminStatus);
      const statusCls = S.statusClass(p.adminStatus);
      return `
        <a class="proj-card" href="admin.html?review=${encodeURIComponent(p.id)}">
          <div class="row-between">
            <span class="proj-title">${esc(p.name)}</span>
            <span class="status-badge ${statusCls}">${esc(statusTxt)}</span>
          </div>
          <div class="proj-meta">
            <span>承辦商：${esc(p.contractorOrg || '-')}</span>
            <span>提交時間：${esc(S.fmtDateTime(p.submission?.at || p.receivedAt))}</span>
            <span>第 ${p.submitCount || 1} 次提交</span>
          </div>
          <div class="row">
            <span class="chip ${st.done === st.total ? 'chip-ok' : ''}">${st.done} / ${st.total} 間</span>
            ${st.issues > 0 ? `<span class="chip chip-bad">${st.issues} 項需跟進</span>` : '<span class="chip chip-ok">無異常</span>'}
            ${p.approval ? `<span class="chip chip-ok">已由 ${esc(p.approval.reviewerName)} 批核</span>` : ''}
          </div>
        </a>`;
    }).join('') : `<div style="text-align:center;padding:28px 12px;color:var(--muted);">此分類目前沒有專案。</div>`;

    const noReviewerBanner = data.reviewers.length === 0 ? `
      <div class="banner banner-warn">
        尚未設定管理員簽署人與簽名。<a href="admin.html?view=settings" style="font-weight:700;margin-left:4px;">立即前往設定 →</a>
      </div>` : '';

    app.innerHTML = `
      <div class="card card-head card-head-admin">
        <h1>管理員審批收件匣</h1>
        <p class="sub">檢視承辦商提交的 45 間泵房巡查記錄，逐房備註、退回修改或批核並自動簽名輸出 PDF。</p>
      </div>

      ${noReviewerBanner}

      <div class="card">
        <h2>匯入承辦商提交</h2>
        <div class="field" style="margin-bottom:10px;">
          <textarea class="input input-box" id="importPasteBox" placeholder="貼上承辦商傳來的提交連結（admin.html#p=...）、代碼或 JSON 內容..."></textarea>
        </div>
        <div class="row">
          <button type="button" class="btn btn-dark btn-sm" id="btnImportPaste">匯入連結 / 代碼</button>
          <button type="button" class="btn btn-sm" id="btnImportJsonBtn">上傳 JSON 檔案</button>
        </div>
      </div>

      <div class="card">
        <div class="row-between" style="margin-bottom:12px;">
          <div class="filter-pills" id="inboxFilters">
            <button type="button" class="pill-btn ${inboxFilter === 'pending' ? 'active' : ''}" data-f="pending">待審批 (${counts.pending})</button>
            <button type="button" class="pill-btn ${inboxFilter === 'returned' ? 'active' : ''}" data-f="returned">已退回 (${counts.returned})</button>
            <button type="button" class="pill-btn ${inboxFilter === 'approved' ? 'active' : ''}" data-f="approved">已批核 (${counts.approved})</button>
            <button type="button" class="pill-btn ${inboxFilter === 'all' ? 'active' : ''}" data-f="all">全部 (${counts.all})</button>
          </div>
        </div>
        ${cardsHTML}
      </div>
    `;

    document.getElementById('inboxFilters').addEventListener('click', e => {
      const btn = e.target.closest('[data-f]');
      if (!btn) return;
      inboxFilter = btn.dataset.f;
      renderInbox();
    });

    document.getElementById('btnImportPaste').addEventListener('click', async () => {
      const raw = document.getElementById('importPasteBox').value.trim();
      if (!raw) return alert('請先貼上連結或 JSON 內容');
      try {
        const payload = await Share.decode(raw);
        handleIncomingPayload(payload);
      } catch (err) {
        alert('無法讀取內容：' + (err.message || '格式不正確'));
      }
    });

    document.getElementById('btnImportJsonBtn').addEventListener('click', () => {
      document.getElementById('adminImportFile').click();
    });
  }

  // ==================== 審批畫面 ====================
  function renderReview(id) {
    const data = AS.load();
    const p = AS.getProject(data, id);
    if (!p) {
      app.innerHTML = `
        <div class="card card-head card-head-admin">
          <h1>找不到此專案</h1>
          <p style="margin-top:12px;"><a class="btn btn-dark" href="admin.html">返回收件匣</a></p>
        </div>`;
      return;
    }

    const st = S.projectStats(p);
    const isApproved = p.adminStatus === 'approved';
    const subSignUrl = Sign.toDataURL(p.submission?.sign);

    // 彙整需跟進項目 (L / R / X / S)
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

    const missingLabels = st.missing.map(rid => {
      const r = CFG.ALL_ROOMS.find(x => x.id === rid);
      return r ? `#${r.id} ${r.roomNo}` : `#${rid}`;
    });

    const issueCardHTML = `
      <div class="card">
        <h2>需跟進項目（${issueRows.length}）</h2>
        ${issueRows.length ? `
          <div class="table-wrap">
            <table class="review-table" style="min-width:520px;">
              <thead>
                <tr><th>房號</th><th>檢查項目</th><th>代碼</th><th>含意</th><th>其他備註</th></tr>
              </thead>
              <tbody>
                ${issueRows.map(x => `
                  <tr>
                    <td><strong>#${x.room.id} ${esc(x.room.roomNo)}</strong></td>
                    <td>${esc(x.col)}</td>
                    <td class="${x.code === 'S' ? 'ck-warn' : 'ck-bad'}" style="text-align:center;">${esc(x.code)}</td>
                    <td>${esc(x.meaning)}</td>
                    <td>${esc(x.remark)}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>` : `<p class="sub">無異常或需跟進項目。</p>`}
      </div>`;

    const missingCardHTML = missingLabels.length ? `
      <div class="card">
        <h2>未巡查泵房（${missingLabels.length}）</h2>
        <div class="row">${missingLabels.map(t => `<span class="chip chip-warn">${esc(t)}</span>`).join('')}</div>
      </div>` : '';

    // 全部記錄表格（依第 1/2/3 頁分組）
    const checkHead = CFG.CHECK_COLUMNS.map(c => `<th title="${esc(c.shortLabel)}">${esc(c.shortLabel.slice(0, 2))}</th>`).join('');
    const tablesHTML = CFG.PAGES.map(page => {
      const rows = page.rooms.map(room => {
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
        const cmtVal = p.comments?.[room.id] || '';
        return `
          <tr class="${e ? '' : 'is-missing'}">
            <td style="text-align:center;font-weight:700;">${room.id}</td>
            <td style="white-space:nowrap;"><strong>${esc(room.roomNo)}</strong><div style="font-size:11px;color:var(--muted);">${esc(room.floor)} ${esc(room.roomType)}</div></td>
            <td style="white-space:nowrap;">${e ? `${esc(e.date)}<br>${esc(e.time)}` : '未巡查'}</td>
            <td style="min-width:130px;">${esc(readingTxt)}</td>
            ${ckCells}
            <td>${esc(e?.remark || '')}</td>
            <td><input class="comment-input" data-comment="${room.id}" value="${esc(cmtVal)}" placeholder="審批備註..." ${isApproved ? 'disabled' : ''} /></td>
          </tr>`;
      }).join('');

      return `
        <div class="card">
          <h2>第 ${page.pageNo} 頁 · ${esc(page.areaLabel.replace('位置', '').trim())}</h2>
          <div class="table-wrap">
            <table class="review-table">
              <thead>
                <tr>
                  <th style="width:32px;">#</th>
                  <th>房號</th>
                  <th>日期 / 時間</th>
                  <th>讀數</th>
                  ${checkHead}
                  <th>其他</th>
                  <th>管理員備註</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>`;
    }).join('');

    const approvalBanner = isApproved && p.approval ? `
      <div class="banner banner-ok">
        <div class="row-between">
          <div>
            <strong>已由 ${esc(p.approval.reviewerName)} 於 ${esc(S.fmtDateTime(p.approval.at))} 批核並簽署</strong>
            ${p.reviewNote ? `<div>批核備註：${esc(p.reviewNote)}</div>` : ''}
          </div>
          <div class="row">
            <button type="button" class="btn btn-sm btn-primary" id="btnNotifyContractor">通知承辦商（連結）</button>
            <button type="button" class="btn btn-sm btn-danger" id="btnRevoke">撤銷批核</button>
          </div>
        </div>
      </div>` : '';

    app.innerHTML = `
      <div class="card card-head card-head-admin">
        <div class="row-between" style="align-items:flex-start;">
          <div>
            <h1>${esc(p.name)}</h1>
            <div class="proj-meta" style="margin-bottom:0;">
              <span>承辦商：${esc(p.contractorOrg || '-')}</span>
              <span>巡查人員：${esc(p.submission?.name || p.inspector || '-')}</span>
              <span>創建日期：${esc(S.fmtDateShort(p.createdDate))}</span>
              <span>提交時間：${esc(S.fmtDateTime(p.submission?.at || p.receivedAt))}</span>
            </div>
          </div>
          <span class="status-badge ${S.statusClass(p.adminStatus)}">${esc(S.statusLabel(p.adminStatus))}</span>
        </div>

        <div class="stat-grid">
          <div class="stat"><b>${st.done} / ${st.total}</b><span>已巡查</span></div>
          <div class="stat"><b>${st.total - st.done}</b><span>未巡查</span></div>
          <div class="stat"><b style="color:${st.issues ? 'var(--bad)' : 'inherit'}">${st.issues}</b><span>需跟進項目</span></div>
        </div>

        <div class="row" style="align-items:center;gap:14px;margin-top:8px;">
          <div>
            <div class="sub" style="margin-bottom:4px;">承辦商簽署</div>
            <div class="sign-preview">${subSignUrl ? `<img src="${subSignUrl}" alt="Contractor Signature" />` : '<span class="sub">無簽名</span>'}</div>
          </div>
          ${p.submission?.note ? `<div style="flex:1;min-width:180px;"><div class="sub" style="margin-bottom:4px;">承辦商備註</div><div class="banner banner-info" style="margin:0;">${esc(p.submission.note)}</div></div>` : ''}
        </div>

        <div class="row" style="margin-top:16px;gap:8px;">
          <a class="btn" href="report.html?project=${encodeURIComponent(p.id)}&view=admin">預覽報表 PDF</a>
          ${!isApproved ? `
            <button type="button" class="btn btn-danger" id="btnReturnModal">退回修改</button>
            <button type="button" class="btn btn-ok" id="btnApproveModal">批核並簽署</button>
          ` : `
            <a class="btn btn-ok" href="report.html?project=${encodeURIComponent(p.id)}&view=admin">列印已簽署 PDF</a>
          `}
        </div>
      </div>

      ${approvalBanner}
      ${issueCardHTML}
      ${missingCardHTML}
      ${tablesHTML}

      <div class="card">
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
    `;

    // 即時儲存逐房管理員備註（用 oninput 屬性避免重複綁定 listener）
    app.querySelectorAll('[data-comment]').forEach(inp => {
      inp.addEventListener('input', () => {
        const d = AS.load();
        const proj = AS.getProject(d, p.id);
        if (!proj) return;
        if (!proj.comments) proj.comments = {};
        const val = inp.value;
        if (val.trim()) proj.comments[inp.dataset.comment] = val;
        else delete proj.comments[inp.dataset.comment];
        AS.save(d);
        p.comments = proj.comments;
      });
    });

    const btnReturn = document.getElementById('btnReturnModal');
    if (btnReturn) btnReturn.addEventListener('click', () => openReturnModal(p.id));

    const btnApprove = document.getElementById('btnApproveModal');
    if (btnApprove) btnApprove.addEventListener('click', () => openApproveModal(p.id));

    const btnNotify = document.getElementById('btnNotifyContractor');
    if (btnNotify) btnNotify.addEventListener('click', () => openApprovedResultModal(p));

    const btnRevoke = document.getElementById('btnRevoke');
    if (btnRevoke) btnRevoke.addEventListener('click', () => {
      if (!confirm('確定要撤銷此專案的批核狀態嗎？')) return;
      AS.revokeApproval(p.id);
      S.toast('已撤銷批核');
      renderReview(p.id);
    });
  }

  function openApproveModal(projectId) {
    const data = AS.load();
    const p = AS.getProject(data, projectId);
    if (!p) return;

    if (data.reviewers.length === 0) {
      modalRoot.innerHTML = `
        <div class="modal-bg" id="apBg">
          <div class="modal" role="dialog" aria-modal="true">
            <h2>尚未設定簽署人</h2>
            <p class="sub">請先到「簽名與設定」新增管理員簽署人並手寫或上傳簽名，批核後即可自動簽名於 3 頁 PDF 報表上。</p>
            <div class="modal-actions">
              <button type="button" class="btn" id="apCancel">取消</button>
              <a class="btn btn-dark" href="admin.html?view=settings">前往簽名與設定 →</a>
            </div>
          </div>
        </div>`;
      document.getElementById('apCancel').addEventListener('click', () => { modalRoot.innerHTML = ''; });
      document.getElementById('apBg').addEventListener('click', e => { if (e.target.id === 'apBg') modalRoot.innerHTML = ''; });
      return;
    }

    const optionsHTML = data.reviewers.map((r, i) => {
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
    }).join('');

    modalRoot.innerHTML = `
      <div class="modal-bg" id="apBg">
        <div class="modal" role="dialog" aria-modal="true">
          <h2>批核並自動簽署</h2>
          <p class="sub" style="margin-bottom:10px;">選擇簽署人後，系統會自動將該簽名套用至全部 3 頁 A4 PDF 報表（簽名僅留在本機）。</p>
          ${optionsHTML}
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

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('apCancel').addEventListener('click', close);
    document.getElementById('apBg').addEventListener('click', e => { if (e.target.id === 'apBg') close(); });
    document.getElementById('apConfirm').addEventListener('click', async () => {
      const chosen = document.querySelector('input[name="rvPick"]:checked');
      if (!chosen) return alert('請選擇簽署人');
      const note = document.getElementById('apNote').value.trim();
      const updated = AS.approve(projectId, chosen.value, note);
      S.toast('已批核並自動簽名');
      renderReview(projectId);
      await openApprovedResultModal(updated);
    });
  }

  async function openApprovedResultModal(p) {
    // 絕對不包含管理員簽名！僅含姓名與時間
    const payload = {
      t: 'approved',
      v: 2,
      projectId: p.id,
      projectName: p.name,
      at: p.approval?.at || new Date().toISOString(),
      reviewer: p.approval?.reviewerName || '管理員',
      reviewerOrg: p.approval?.reviewerOrg || '香港理工大學職員'
    };
    const url = await Share.buildLink('project.html', payload);

    modalRoot.innerHTML = `
      <div class="modal-bg" id="arBg">
        <div class="modal" role="dialog" aria-modal="true">
          <h2>批核完成</h2>
          <p class="sub" style="margin-bottom:12px;">
            已自動簽署於 3 頁 PDF 報表。請在下方直接列印已簽署 PDF，或把通知連結傳回給承辦商（此連結<b>不含</b>管理員簽名圖片）。
          </p>
          <div class="row" style="gap:8px;margin-bottom:12px;">
            <a class="btn btn-primary" href="report.html?project=${encodeURIComponent(p.id)}&view=admin" style="flex:1;">列印已簽署 PDF</a>
            <button type="button" class="btn" id="btnShareApproved" style="flex:1;">通知承辦商</button>
          </div>
          <div class="field">
            <label class="label">批核通知連結</label>
            <textarea class="input input-box" readonly style="font-size:12px;word-break:break-all;min-height:70px;">${esc(url)}</textarea>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" id="arCopy">複製連結</button>
            <button type="button" class="btn btn-dark" id="arClose">完成</button>
          </div>
        </div>
      </div>`;

    document.getElementById('btnShareApproved').addEventListener('click', async () => {
      const res = await Share.shareOrCopy(url, `${p.name} — 已批核`);
      if (res === 'copied') S.toast('已複製通知連結');
    });
    document.getElementById('arCopy').addEventListener('click', async () => {
      if (await Share.copyText(url)) S.toast('已複製通知連結');
    });
    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('arClose').addEventListener('click', close);
    document.getElementById('arBg').addEventListener('click', e => { if (e.target.id === 'arBg') close(); });
  }

  function openReturnModal(projectId) {
    const data = AS.load();
    const p = AS.getProject(data, projectId);
    if (!p) return;
    const cmtEntries = Object.entries(p.comments || {}).filter(([, v]) => String(v || '').trim());

    modalRoot.innerHTML = `
      <div class="modal-bg" id="rtBg">
        <div class="modal" role="dialog" aria-modal="true">
          <h2>退回承辦商修改</h2>
          <p class="sub" style="margin-bottom:10px;">目前已有 <b>${cmtEntries.length}</b> 間泵房填寫了管理員備註。</p>
          <div class="field">
            <label class="label">整體說明備註${cmtEntries.length === 0 ? '<span class="req">*</span>' : '<span class="hint">選填</span>'}</label>
            <textarea class="input input-box" id="rtNote" placeholder="請說明需修改的地方...">${esc(p.reviewNote || '')}</textarea>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" id="rtCancel">取消</button>
            <button type="button" class="btn btn-danger" id="rtConfirm">確認退回並產生連結</button>
          </div>
        </div>
      </div>`;

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('rtCancel').addEventListener('click', close);
    document.getElementById('rtBg').addEventListener('click', e => { if (e.target.id === 'rtBg') close(); });
    document.getElementById('rtConfirm').addEventListener('click', async () => {
      const note = document.getElementById('rtNote').value.trim();
      if (!note && cmtEntries.length === 0) {
        return alert('請填寫整體備註，或先在表格為特定泵房加上備註。');
      }
      const updated = AS.returnProject(projectId, note);
      const reviewerName = data.reviewers[0]?.name || '管理員';
      const payload = {
        t: 'return',
        v: 2,
        projectId: updated.id,
        projectName: updated.name,
        at: new Date().toISOString(),
        reviewer: reviewerName,
        note,
        comments: updated.comments || {}
      };
      const url = await Share.buildLink('project.html', payload);
      renderReview(projectId);

      modalRoot.innerHTML = `
        <div class="modal-bg" id="rtResBg">
          <div class="modal" role="dialog" aria-modal="true">
            <h2>已退回，請傳送連結給承辦商</h2>
            <p class="sub" style="margin-bottom:10px;">承辦商打開連結後即可看到全部退回備註並修改重新提交。</p>
            <div class="field">
              <textarea class="input input-box" readonly style="font-size:12px;word-break:break-all;min-height:80px;">${esc(url)}</textarea>
            </div>
            <div class="row" style="gap:8px;">
              <button type="button" class="btn btn-primary" id="rtShare" style="flex:1;">分享給承辦商</button>
              <button type="button" class="btn" id="rtCopy">複製連結</button>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn" id="rtDone">完成</button>
            </div>
          </div>
        </div>`;
      document.getElementById('rtShare').addEventListener('click', async () => {
        if ((await Share.shareOrCopy(url, `${updated.name} — 退回修改`)) === 'copied') S.toast('已複製連結');
      });
      document.getElementById('rtCopy').addEventListener('click', async () => {
        if (await Share.copyText(url)) S.toast('已複製連結');
      });
      const done = () => { modalRoot.innerHTML = ''; };
      document.getElementById('rtDone').addEventListener('click', done);
      document.getElementById('rtResBg').addEventListener('click', e => { if (e.target.id === 'rtResBg') done(); });
    });
  }

  // ==================== 簽名與設定頁 ====================
  function renderSettings() {
    const data = AS.load();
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
    }).join('') : `<p class="sub" style="padding:12px 0;">尚未新增任何簽署人，請按上方「＋ 新增簽署人」直接在網站內簽名或上傳簽名圖片。</p>`;

    app.innerHTML = `
      <div class="card card-head card-head-admin">
        <h1>管理員簽名與系統設定</h1>
        <p class="sub">所有簽署人簽名只儲存在這部電腦的瀏覽器內，不會上傳至 GitHub，也不會放進傳給承辦商的任何連結。</p>
      </div>

      <div class="card">
        <div class="row-between" style="margin-bottom:12px;">
          <h2 style="margin:0;">授權簽署人列表</h2>
          <button type="button" class="btn btn-dark btn-sm" id="btnAddReviewer">＋ 新增簽署人</button>
        </div>
        ${listHTML}
      </div>

      <div class="card">
        <h2>修改管理員 PIN 碼</h2>
        <form id="chgPinForm" class="grid-2" style="align-items:end;">
          <div class="field" style="margin:0;">
            <label class="label">新 PIN 碼（4–8 位數字）</label>
            <input class="input input-box" id="newPin1" type="password" inputmode="numeric" maxlength="8" required />
          </div>
          <div class="field" style="margin:0;">
            <label class="label">再次輸入新 PIN</label>
            <div class="row" style="flex-wrap:nowrap;">
              <input class="input input-box" id="newPin2" type="password" inputmode="numeric" maxlength="8" required style="flex:1;" />
              <button type="submit" class="btn btn-dark">更新</button>
            </div>
          </div>
        </form>
      </div>

      <div class="card">
        <h2>管理員資料備份</h2>
        <div class="banner banner-warn">警告：備份 JSON 檔案<strong>內含管理員簽名圖片</strong>，請妥善保管，切勿上傳至公開 GitHub 儲存庫。</div>
        <div class="row">
          <button type="button" class="btn btn-sm" id="btnExportAdmin">匯出管理員備份 JSON</button>
          <button type="button" class="btn btn-sm" id="btnImportAdmin">匯入管理員備份 JSON</button>
        </div>
      </div>
    `;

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

    document.getElementById('chgPinForm').addEventListener('submit', async e => {
      e.preventDefault();
      const p1 = document.getElementById('newPin1').value.trim();
      const p2 = document.getElementById('newPin2').value.trim();
      if (!/^\d{4,8}$/.test(p1)) return alert('PIN 碼必須為 4 至 8 位數字');
      if (p1 !== p2) return alert('兩次輸入的 PIN 碼不一致');
      await AS.setPin(p1);
      e.target.reset();
      S.toast('已更新管理員 PIN 碼');
    });

    document.getElementById('btnExportAdmin').addEventListener('click', () => {
      const d = S.todayISO();
      S.download(JSON.stringify(AS.load(), null, 2), `pump-room-admin-backup-${d}.json`, 'application/json');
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

  // 全域檔案匯入監聽
  document.getElementById('adminImportFile').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const payload = JSON.parse(String(reader.result || ''));
        handleIncomingPayload(payload);
      } catch (err) {
        alert('JSON 檔案格式不正確');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  document.getElementById('adminBackupFile').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.projects)) {
          throw new Error('格式不正確');
        }
        if (!confirm('匯入備份會覆蓋此裝置目前的管理員設定、簽署人與審批收件匣，確定繼續嗎？')) return;
        const cur = AS.load();
        AS.save({
          pinHash: parsed.pinHash || cur.pinHash,
          settings: parsed.settings || cur.settings,
          reviewers: Array.isArray(parsed.reviewers) ? parsed.reviewers : cur.reviewers,
          projects: parsed.projects
        });
        S.toast('已還原管理員備份');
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
