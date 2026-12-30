/**
 * 承辦商主頁：巡查專案列表、建立專案（選創建日期）、設定 QR 掃碼預設專案
 */
(() => {
  const S = window.Store;
  const esc = S.escapeHtml;
  const app = document.getElementById('app');
  const modalRoot = document.getElementById('modalRoot');

  let data = S.load();

  function sortedProjects() {
    return [...data.projects].sort((a, b) =>
      String(b.createdDate || b.createdAt || '').localeCompare(String(a.createdDate || a.createdAt || ''))
      || String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
    );
  }

  function renderProjectCard(p) {
    const st = S.projectStats(p);
    const pct = Math.round((st.done / st.total) * 100);
    const isActive = p.id === data.activeProjectId;
    const statusCls = S.statusClass(p.status);
    const statusTxt = S.statusLabel(p.status);
    const issueChip = st.issues > 0 ? `<span class="chip chip-bad">${st.issues} 項需跟進</span>` : '';
    const activeChip = isActive ? '<span class="chip chip-accent">掃碼預設專案</span>' : '';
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
            ${setActiveBtn}
            <a class="btn btn-sm" href="project.html?id=${encodeURIComponent(p.id)}">開啟 →</a>
          </div>
        </div>
      </div>`;
  }

  function render() {
    const list = sortedProjects();
    const activeProj = S.getProject(data, data.activeProjectId);

    const listHTML = list.length
      ? list.map(renderProjectCard).join('')
      : `<div style="text-align:center;padding:28px 12px;color:var(--muted);">
           <p style="margin:0 0 12px;font-size:15px;">尚未有巡查專案，請先建立第一個專案。</p>
           <button type="button" class="btn btn-primary" data-act="new">＋ 新增巡查專案</button>
         </div>`;

    const activeBanner = activeProj
      ? `<div class="banner banner-info">
           掃描泵房門口 QR Code（<code>form.html?room=N</code>）後，記錄會自動存入「<b>${esc(activeProj.name)}</b>」。
         </div>`
      : '';

    app.innerHTML = `
      <div class="card card-head">
        <div class="row-between" style="align-items:flex-start;">
          <div>
            <h1>香港理工大學消防泵房巡查</h1>
            <p class="sub">RNB Engineering Hong Kong Limited 創基工程 · 以專案管理每次 45 間泵房巡查</p>
          </div>
        </div>
        <div class="row" style="margin-top:16px;gap:10px;">
          <button type="button" class="btn btn-primary" data-act="new" style="flex:1 1 150px;">＋ 新增巡查專案</button>
          <a class="btn" href="qr.html" style="flex:1 1 130px;">列印 QR Code</a>
        </div>
      </div>

      ${activeBanner}

      <div class="card">
        <div class="row-between" style="margin-bottom:12px;">
          <h2 style="margin:0;">巡查專案列表</h2>
          <span class="sub">共 ${list.length} 個專案</span>
        </div>
        ${listHTML}
      </div>

      <div class="card">
        <h2>資料管理</h2>
        <div class="row">
          <button type="button" class="btn btn-sm" data-act="export">匯出全部資料 (JSON)</button>
          <button type="button" class="btn btn-sm" data-act="import">匯入 / 合併資料</button>
          <button type="button" class="btn btn-sm btn-text" data-act="sample">載入示範專案</button>
        </div>
        <p class="sub" style="margin-top:8px;">資料只儲存在目前裝置的瀏覽器，換手機或電腦前請先匯出 JSON 備份。</p>
      </div>

      <p class="page-foot">
        <a href="admin.html">管理員入口（審批與簽名）</a> · <a href="report.html?project=sample">預覽示範報表</a>
      </p>
    `;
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

    document.getElementById('npCreate').addEventListener('click', () => {
      const createdDate = dateEl.value || S.todayISO();
      const name = nameEl.value.trim() || S.monthTitle(createdDate);
      const inspector = document.getElementById('npInspector').value.trim() || S.DEFAULT_INSPECTOR;
      const contractorOrg = document.getElementById('npOrg').value.trim() || S.DEFAULT_CONTRACTOR;

      const p = S.newProject({ name, createdDate, inspector, contractorOrg });
      data.projects.unshift(p);
      data.activeProjectId = p.id;
      S.save(data);
      S.setInspector(inspector);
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
})();
