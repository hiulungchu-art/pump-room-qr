/**
 * 承辦商主頁：巡查專案列表、建立專案、自動同步雲端與 Google Drive 已批核存檔
 */
(() => {
  const CFG = window.PUMP_ROOM_CONFIG;
  const S = window.Store;
  const DS = window.DriveSync;
  const esc = S.escapeHtml;
  const app = document.getElementById('app');
  const modalRoot = document.getElementById('modalRoot');

  let data = S.load();
  let syncStatus = DS && DS.isConfigured() ? 'busy' : 'local';
  let archiveState = {
    ...(DS ? DS.getCachedArchive() : { items: [], folderUrl: '' }),
    loading: false,
    error: '',
    mode: ''
  };

  function sortedProjects() {
    return [...data.projects].sort((a, b) =>
      String(b.createdDate || b.createdAt || '').localeCompare(String(a.createdDate || a.createdAt || ''))
      || String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
    );
  }

  function driveUrlForProject(p) {
    if (p.driveFile && p.driveFile.url) return p.driveFile.url;
    if (p.review && p.review.driveUrl) return p.review.driveUrl;
    const matched = (archiveState.items || []).find(it => String(it.projectId || '') === String(p.id));
    return matched ? matched.url : '';
  }

  function syncPillHTML() {
    if (!DS || !DS.isConfigured()) return `<span class="sync-pill">本機模式</span>`;
    if (syncStatus === 'busy') return `<span class="sync-pill busy">雲端同步中...</span>`;
    if (syncStatus === 'ok') return `<span class="sync-pill ok">雲端已同步</span>`;
    return `<span class="sync-pill warn">暫用本機資料</span>`;
  }

  function renderProjectCard(p) {
    const st = S.projectStats(p);
    const pct = Math.round((st.done / st.total) * 100);
    const isActive = p.id === data.activeProjectId;
    const statusCls = S.statusClass(p.status);
    const statusTxt = S.statusLabel(p.status);
    const issueChip = st.issues > 0 ? `<span class="chip chip-bad">${st.issues} 項需跟進</span>` : '';
    const activeChip = isActive ? '<span class="chip chip-accent">掃碼預設專案</span>' : '';
    const driveUrl = driveUrlForProject(p);
    const driveBtn = driveUrl
      ? `<a class="btn btn-sm btn-drive" href="${esc(driveUrl)}" target="_blank" rel="noopener">Drive PDF</a>`
      : '';
    const setActiveBtn = (!isActive && p.status !== 'approved')
      ? `<button type="button" class="btn btn-sm" data-set-active="${esc(p.id)}">設為預設</button>`
      : '';

    return `
      <div class="proj-card ${isActive ? 'is-active' : ''}">
        <a href="project.html?id=${encodeURIComponent(p.id)}" style="text-decoration:none;color:inherit;display:block;">
          <div class="row-between">
            <span class="proj-title">${esc(p.name)}</span>
            <span class="status-badge ${statusCls}">${esc(statusTxt)}</span>
          </div>
          <div class="proj-meta">
            <span>創建日期：${esc(S.fmtDateShort(p.createdDate))}</span>
            <span>巡查人員：${esc(p.inspector || '-')}</span>
          </div>
          <div class="progress"><div style="width:${pct}%"></div></div>
        </a>
        <div class="proj-foot">
          <div class="row">
            <span class="chip ${st.done === st.total ? 'chip-ok' : ''}">${st.done} / ${st.total} 間</span>
            ${issueChip}
            ${activeChip}
          </div>
          <div class="row">
            ${driveBtn}
            ${setActiveBtn}
            <a class="btn btn-sm" href="project.html?id=${encodeURIComponent(p.id)}">開啟 →</a>
          </div>
        </div>
      </div>`;
  }

  function renderArchiveCardHTML() {
    const configured = DS && DS.isConfigured();
    const cfg = DS ? DS.getConfig() : { folderUrl: '' };
    const folderUrl = archiveState.folderUrl || cfg.folderUrl || '';
    const items = archiveState.items || [];

    const folderBtn = folderUrl
      ? `<a class="btn btn-sm" href="${esc(folderUrl)}" target="_blank" rel="noopener">開啟 Drive 資料夾</a>`
      : '';
    const refreshBtn = configured
      ? `<button type="button" class="btn btn-sm" data-act="refresh-archive" ${archiveState.loading ? 'disabled' : ''}>${archiveState.loading ? '同步中...' : '重新整理'}</button>`
      : '';

    let bodyHTML = '';
    if (!configured && items.length === 0) {
      bodyHTML = `
        <p class="sub">
          尚未連接 Google Drive 自動存檔與跨裝置同步。管理員可於 <a href="admin.html?view=settings">管理員 → 簽名與設定</a> 貼上一次性的 Apps Script 網址啟用。
        </p>`;
    } else if (archiveState.error && items.length === 0) {
      bodyHTML = `<div class="drive-status warn">${esc(archiveState.error)}</div>`;
    } else if (items.length === 0) {
      bodyHTML = `<p class="sub">${archiveState.loading ? '正在讀取 Google Drive 存檔清單...' : '目前尚未有已批核存檔 PDF。管理員批核專案後，PDF 副本會自動出現在這裡。'}</p>`;
    } else {
      bodyHTML = `
        ${archiveState.error ? `<div class="drive-status warn">${esc(archiveState.error)}</div>` : ''}
        <div class="drive-archive-list">
          ${items.map(it => {
            const doneTxt = (typeof it.done === 'number' && typeof it.total === 'number')
              ? `<span class="chip ${it.done === it.total ? 'chip-ok' : ''}">${it.done} / ${it.total} 間</span>`
              : '';
            const issueTxt = (typeof it.issues === 'number' && it.issues > 0)
              ? `<span class="chip chip-bad">${it.issues} 項需跟進</span>`
              : '';
            return `
              <div class="drive-archive-item">
                <div class="meta-col">
                  <div class="drive-archive-title">${esc(it.projectName || it.fileName || '已批核報表')}</div>
                  <div class="drive-archive-sub">
                    ${it.createdDate ? `<span>建立：${esc(S.fmtDateShort(it.createdDate))}</span>` : ''}
                    ${it.reviewerName ? `<span>批核：${esc(it.reviewerName)}</span>` : ''}
                    ${it.approvedAt ? `<span>時間：${esc(S.fmtDateTime(it.approvedAt))}</span>` : ''}
                  </div>
                  ${(doneTxt || issueTxt) ? `<div class="row" style="margin-top:6px;gap:6px;">${doneTxt}${issueTxt}</div>` : ''}
                </div>
                <div class="row">
                  <a class="btn btn-sm btn-drive" href="${esc(it.url)}" target="_blank" rel="noopener">開啟 Drive PDF</a>
                </div>
              </div>`;
          }).join('')}
        </div>`;
    }

    return `
      <div class="card">
        <div class="row-between" style="margin-bottom:10px;">
          <h2 style="margin:0;">已批核存檔（Google Drive）</h2>
          <div class="row">${refreshBtn}${folderBtn}</div>
        </div>
        ${bodyHTML}
      </div>`;
  }

  function quickCardHTML(p) {
    if (!p) return '';
    if (p.status === 'submitted') {
      return `
        <div class="banner banner-info">
          <div class="row-between" style="gap:8px;">
            <span>「<b>${esc(p.name)}</b>」已提交審批，等待管理員簽署。</span>
            <a class="btn btn-sm btn-dark" href="admin.html?review=${encodeURIComponent(p.id)}">查看 PDF</a>
          </div>
        </div>`;
    }
    if (p.status === 'approved') {
      const driveUrl = driveUrlForProject(p);
      return `
        <div class="banner banner-ok">
          <div class="row-between" style="gap:8px;">
            <span>「<b>${esc(p.name)}</b>」已批核完成。</span>
            ${driveUrl ? `<a class="btn btn-sm btn-drive" href="${esc(driveUrl)}" target="_blank" rel="noopener">開啟 Drive PDF</a>` : ''}
          </div>
        </div>`;
    }

    const st = S.projectStats(p);
    const pct = Math.round((st.done / st.total) * 100);
    const retBanner = (p.status === 'returned' && p.review?.note)
      ? `<div class="banner banner-bad" style="margin-top:10px;margin-bottom:0;"><strong>退回說明：</strong>${esc(p.review.note)}</div>`
      : '';

    const groupsHTML = CFG.PAGES.map(page => {
      const doneCount = page.rooms.filter(r => p.entries && p.entries[r.id]).length;
      const tiles = page.rooms.map(room => {
        const entry = p.entries && p.entries[room.id];
        const hasIssue = entry && (entry.checks || []).some(S.isIssue);
        const cls = hasIssue ? 'issue' : (entry ? 'done' : '');
        return `<a class="room-tile ${cls}" href="form.html?room=${room.id}&project=${encodeURIComponent(p.id)}" title="#${room.id} ${esc(room.roomNo)}"><b>${room.id}</b><span>${esc(room.roomNo)}</span></a>`;
      }).join('');
      return `
        <div class="room-tiles-group">
          <h3>第 ${page.pageNo} 頁 · ${esc(page.areaLabel.replace('位置', '').trim())}（${doneCount} / ${page.rooms.length}）</h3>
          <div class="room-tiles">${tiles}</div>
        </div>`;
    }).join('');

    return `
      <div class="card card-head">
        <div class="row-between" style="align-items:flex-start;">
          <div>
            <h2 style="margin-bottom:4px;">繼續巡查</h2>
            <div style="font-family:var(--font-serif);font-size:18px;font-weight:700;color:var(--ink);">${esc(p.name)}</div>
            <div class="proj-meta" style="margin:4px 0 8px;">
              <span>${st.done} / ${st.total} 間已巡查</span>
              <span>${st.issues} 項需跟進</span>
            </div>
          </div>
          <span class="status-badge ${S.statusClass(p.status)}">${esc(S.statusLabel(p.status))}</span>
        </div>
        <div class="progress"><div style="width:${pct}%"></div></div>
        ${retBanner}
        ${groupsHTML}
        <div class="tile-legend">
          <span class="chip">未巡查</span>
          <span class="chip chip-ok">已完成</span>
          <span class="chip chip-bad">需跟進</span>
        </div>
        <div class="row" style="margin-top:14px;gap:8px;">
          <a class="btn btn-sm" href="project.html?id=${encodeURIComponent(p.id)}">開啟專案詳情</a>
          ${st.done > 0 ? `<a class="btn btn-sm btn-primary" href="project.html?id=${encodeURIComponent(p.id)}">提交審批 →</a>` : ''}
        </div>
      </div>`;
  }

  function render() {
    const list = sortedProjects();
    const activeProj = S.getProject(data, data.activeProjectId);
    const submittedCount = list.filter(p => p.status === 'submitted').length;
    const approvedCount = list.filter(p => p.status === 'approved').length;

    const listHTML = list.length
      ? list.map(renderProjectCard).join('')
      : `<div style="text-align:center;padding:28px 12px;color:var(--muted);">
           <p style="margin:0 0 12px;font-size:15px;">尚未有巡查專案，請先建立第一個專案。</p>
           <button type="button" class="btn btn-primary" data-act="new">＋ 新增巡查專案</button>
         </div>`;

    app.innerHTML = `
      <section class="hero">
        <div class="row-between" style="align-items:flex-start;">
          <div>
            <div class="eyebrow">PolyU · Fire Protection System</div>
            <h1>消防泵房巡查</h1>
            <p class="sub">RNB Engineering Hong Kong Limited 創基工程 · 掃描 QR 即可填寫，提交後直接送交管理員審批</p>
          </div>
          ${syncPillHTML()}
        </div>
        <div class="hero-stats">
          <div class="hero-stat"><b>${list.length}</b><span>巡查專案</span></div>
          <div class="hero-stat"><b>${submittedCount}</b><span>待審批</span></div>
          <div class="hero-stat"><b>${approvedCount}</b><span>已批核</span></div>
        </div>
        <div class="hero-actions">
          <button type="button" class="btn btn-primary" data-act="new">＋ 新增巡查專案</button>
          <a class="btn btn-glass" href="qr.html">QR 海報</a>
          <a class="btn btn-glass" href="admin.html">管理員審批</a>
        </div>
      </section>

      ${quickCardHTML(activeProj)}

      <div class="card">
        <div class="row-between" style="margin-bottom:12px;">
          <h2 style="margin:0;">巡查專案列表</h2>
          <span class="sub">共 ${list.length} 個專案</span>
        </div>
        ${listHTML}
      </div>

      ${renderArchiveCardHTML()}

      <div class="card">
        <h2>資料管理</h2>
        <div class="row">
          <button type="button" class="btn btn-sm" data-act="export">匯出備份 (JSON)</button>
          <button type="button" class="btn btn-sm" data-act="import">還原備份</button>
          <button type="button" class="btn btn-sm btn-text" data-act="sample">載入示範專案</button>
        </div>
        <p class="sub" style="margin-top:8px;">
          ${DS && DS.isConfigured()
            ? '已啟用雲端同步：填寫與提交的專案會自動同步至管理員審批中心，已批核 PDF 存檔由 Google Drive 管理。'
            : '同一裝置的承辦商與管理員畫面即時互通；如需跨裝置同步與自動存檔 PDF，請於管理員設定頁啟用 Google Drive。'}
        </p>
      </div>

      <p class="page-foot">
        <a href="admin.html">管理員審批中心</a> · <a href="report.html?project=sample">預覽示範報表</a>
      </p>
    `;
  }

  async function syncCloud() {
    if (!DS || !DS.isConfigured()) return;
    syncStatus = 'busy';
    archiveState.loading = true;
    archiveState.error = '';
    render();
    const res = await DS.pullProjects();
    archiveState.loading = false;
    data = S.load();
    archiveState.items = res.archive || DS.getCachedArchive().items || [];
    archiveState.folderUrl = res.folderUrl || archiveState.folderUrl || '';
    archiveState.mode = res.mode || '';
    if (res.ok) {
      syncStatus = 'ok';
      archiveState.error = '';
    } else {
      syncStatus = 'warn';
      archiveState.error = res.error || '';
    }
    render();
  }

  function openNewProjectModal() {
    const today = S.todayISO();
    const defaultName = S.monthTitle(today);
    const defaultInspector = S.getInspector();
    let nameEdited = false;

    modalRoot.innerHTML = `
      <div class="modal-bg" id="newModalBg">
        <div class="modal" role="dialog" aria-modal="true">
          <h2>新增巡查專案</h2>
          <div class="field">
            <label class="label" for="npDate">創建日期<span class="req">*</span></label>
            <input class="input input-box" id="npDate" type="date" value="${esc(today)}" />
          </div>
          <div class="field">
            <label class="label" for="npName">專案名稱<span class="req">*</span></label>
            <input class="input input-box" id="npName" value="${esc(defaultName)}" placeholder="例如：2027年1月 消防泵房巡查" />
          </div>
          <div class="field">
            <label class="label" for="npInspector">預設巡查人員</label>
            <input class="input input-box" id="npInspector" value="${esc(defaultInspector)}" />
          </div>
          <div class="field">
            <label class="label" for="npOrg">承辦商名稱</label>
            <input class="input input-box" id="npOrg" value="${esc(S.DEFAULT_CONTRACTOR)}" />
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" id="npCancel">取消</button>
            <button type="button" class="btn btn-primary" id="npCreate">建立並進入專案</button>
          </div>
        </div>
      </div>`;

    const dateEl = document.getElementById('npDate');
    const nameEl = document.getElementById('npName');

    nameEl.addEventListener('input', () => { nameEdited = true; });
    dateEl.addEventListener('input', () => {
      if (!nameEdited && dateEl.value) {
        nameEl.value = S.monthTitle(dateEl.value);
      }
    });

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('npCancel').addEventListener('click', close);
    document.getElementById('newModalBg').addEventListener('click', e => {
      if (e.target.id === 'newModalBg') close();
    });

    document.getElementById('npCreate').addEventListener('click', async () => {
      const btn = document.getElementById('npCreate');
      btn.disabled = true;
      const createdDate = dateEl.value || S.todayISO();
      const name = nameEl.value.trim() || S.monthTitle(createdDate);
      const inspector = document.getElementById('npInspector').value.trim() || S.DEFAULT_INSPECTOR;
      const contractorOrg = document.getElementById('npOrg').value.trim() || S.DEFAULT_CONTRACTOR;

      const p = S.newProject({ name, createdDate, inspector, contractorOrg });
      data.projects.unshift(p);
      data.activeProjectId = p.id;
      S.save(data);
      S.setInspector(inspector);
      if (DS && DS.isConfigured()) {
        await Promise.race([DS.pushProject(p), new Promise(r => setTimeout(r, 2000))]);
      }
      location.href = `project.html?id=${encodeURIComponent(p.id)}`;
    });
  }

  app.addEventListener('click', e => {
    const setAct = e.target.closest('[data-set-active]');
    if (setAct) {
      S.setActive(data, setAct.dataset.setActive);
      S.toast('已設為 QR 掃碼預設專案');
      render();
      return;
    }

    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    const act = actEl.dataset.act;

    if (act === 'new') {
      openNewProjectModal();
    } else if (act === 'refresh-archive') {
      syncCloud();
    } else if (act === 'export') {
      const d = S.todayISO();
      S.download(JSON.stringify(data, null, 2), `pump-room-projects-${d}.json`, 'application/json');
    } else if (act === 'import') {
      document.getElementById('importFile').click();
    } else if (act === 'sample') {
      let existing = S.getProject(data, 'p-sample-2026-10');
      if (!existing) {
        existing = S.createSampleProject();
        data.projects.push(existing);
      }
      data.activeProjectId = existing.id;
      S.save(data);
      if (DS && DS.isConfigured()) DS.pushProject(existing);
      render();
      S.toast('已載入示範專案（2026年10月）');
    }
  });

  document.getElementById('importFile').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const res = S.mergeBackup(data, JSON.parse(reader.result));
        data = S.load();
        if (!data.activeProjectId && data.projects.length) {
          data.activeProjectId = data.projects[0].id;
          S.save(data);
        }
        render();
        S.toast(`匯入完成：新增 ${res.added} 個、合併 ${res.merged} 個專案`);
      } catch (err) {
        alert('檔案格式不正確');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  render();
  if (DS && DS.isConfigured()) {
    syncCloud();
  }
})();
