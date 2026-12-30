/**
 * 專案詳情頁（承辦商端）：45 間進度、簽名後直接提交至管理員審批中心（免複製長連結、免手動匯入）
 */
(() => {
  const CFG = window.PUMP_ROOM_CONFIG;
  const S = window.Store;
  const DS = window.DriveSync;
  const Share = window.Share;
  const Sign = window.Sign;
  const esc = S.escapeHtml;
  const app = document.getElementById('app');
  const modalRoot = document.getElementById('modalRoot');

  const params = new URLSearchParams(location.search);
  let data = S.load();
  let project = null;
  let adminMessageError = '';
  let archiveDriveUrl = '';

  function fmtDateShortMD(iso) {
    if (!iso) return '';
    const m = String(iso).match(/^\d{4}-(\d{2})-(\d{2})/);
    return m ? `${Number(m[1])}/${Number(m[2])}` : String(iso);
  }

  function currentDriveUrl() {
    if (project?.driveFile?.url) return project.driveFile.url;
    if (project?.review?.driveUrl) return project.review.driveUrl;
    if (archiveDriveUrl) return archiveDriveUrl;
    const matched = DS && project ? DS.findByProjectId(project.id) : null;
    return matched ? matched.url : '';
  }

  async function init() {
    // 保留舊版 #p= 通知相容性
    if (location.hash && location.hash.includes('#p=')) {
      try {
        const payload = await Share.decode(location.hash);
        const res = S.applyAdminMessage(data, payload);
        if (res.ok) {
          project = res.project;
          history.replaceState(null, '', `project.html?id=${encodeURIComponent(project.id)}`);
          S.toast(payload.t === 'approved' ? '管理員已批核此專案' : '管理員已退回此專案，請查看備註');
        } else {
          adminMessageError = res.reason;
          history.replaceState(null, '', `project.html${params.get('id') ? '?id=' + encodeURIComponent(params.get('id')) : ''}`);
        }
      } catch (e) {
        adminMessageError = '連結資料損壞或無法讀取：' + (e.message || '');
      }
    }

    if (!project) {
      project = S.getProject(data, params.get('id'));
    }

    if (!project && DS && DS.isConfigured() && params.get('id')) {
      app.innerHTML = `<div class="card card-head"><h1>正在讀取雲端專案...</h1></div>`;
      const pull = await DS.pullProjects();
      data = S.load();
      project = S.getProject(data, params.get('id'));
      if (pull.ok) {
        const found = (pull.archive || []).find(it => String(it.projectId || '') === String(params.get('id')));
        if (found?.url) archiveDriveUrl = found.url;
      }
    }

    if (!project) {
      app.innerHTML = `
        <div class="card card-head">
          <h1>找不到此專案</h1>
          <p class="sub">${esc(adminMessageError || '此裝置上找不到指定的巡查專案，可能已被刪除或尚未同步。')}</p>
          <p style="margin-top:16px;"><a class="btn btn-primary" href="index.html">返回專案列表</a></p>
        </div>`;
      return;
    }

    document.title = `${project.name} · 消防泵房巡查`;
    render();

    if (DS && DS.isConfigured()) {
      const pull = await DS.pullProjects();
      if (pull.ok) {
        data = S.load();
        const latest = S.getProject(data, project.id);
        const found = (pull.archive || []).find(it => String(it.projectId || '') === String(project.id));
        const newDriveUrl = found?.url || '';
        if (pull.changed || (newDriveUrl && newDriveUrl !== archiveDriveUrl)) {
          if (latest) project = latest;
          if (newDriveUrl) archiveDriveUrl = newDriveUrl;
          render();
        }
      }
    }
  }

  function statusBannerHTML() {
    const p = project;
    const rev = p.review;
    if (p.status === 'returned' && rev) {
      const commentCount = Object.values(rev.comments || {}).filter(v => String(v || '').trim()).length;
      return `
        <div class="banner banner-bad">
          <strong>管理員已退回修改</strong>（${esc(rev.reviewer || '管理員')} · ${esc(S.fmtDateTime(rev.at))}）
          ${rev.note ? `<div style="margin-top:4px;">說明：${esc(rev.note)}</div>` : ''}
          ${commentCount ? `<div style="margin-top:4px;">共 <b>${commentCount}</b> 間泵房有個別備註，請修改後重新提交。</div>` : ''}
        </div>`;
    }
    if (p.status === 'submitted') {
      return `
        <div class="banner banner-info">
          <div class="row-between" style="gap:8px;">
            <div>
              <strong>已於 ${esc(S.fmtDateTime(p.submission?.at))} 提交審批（第 ${p.submitCount || 1} 次）</strong>
              <div style="font-size:13px;">專案已直接送至管理員審批中心，等待簽署。</div>
            </div>
            <div class="row">
              <a class="btn btn-sm btn-dark" href="admin.html?review=${encodeURIComponent(p.id)}">前往管理員審批 →</a>
              <button type="button" class="btn btn-sm" data-act="withdraw">撤回修改</button>
            </div>
          </div>
        </div>`;
    }
    if (p.status === 'approved' && rev) {
      const driveUrl = currentDriveUrl();
      return `
        <div class="banner banner-ok">
          <div class="row-between" style="gap:10px;">
            <div>
              <strong>已由 ${esc(rev.reviewer || '管理員')} 於 ${esc(S.fmtDateTime(rev.at))} 批核</strong>
              <div style="font-size:13px;">${driveUrl ? '已批核並簽署的 PDF 副本已存檔至 Google Drive。' : '已簽署的 PDF 報表可於管理員審批中心檢視或下載。'}</div>
            </div>
            ${driveUrl ? `<a class="btn btn-sm btn-drive" href="${esc(driveUrl)}" target="_blank" rel="noopener">開啟已批核 PDF（Google Drive）</a>` : ''}
          </div>
        </div>`;
    }
    return '';
  }

  function roomItemHTML(room) {
    const e = project.entries[room.id];
    const issueCount = e ? (e.checks || []).filter(S.isIssue).length : 0;
    const cls = e ? (issueCount ? 'issue' : 'done') : '';
    const where = [room.floor, room.roomType].filter(Boolean).join(' ');
    const adminComment = project.review?.comments?.[room.id] || '';
    const statusChip = e
      ? `<span class="chip ${issueCount ? 'chip-bad' : 'chip-ok'}">${issueCount ? `${issueCount} 項跟進` : '✓'} ${fmtDateShortMD(e.date)} ${esc(e.time)}</span>`
      : '<span class="chip">未巡查</span>';
    const cmtChip = adminComment ? `<span class="chip chip-warn">管理員備註</span>` : '';

    return `
      <a class="room-item ${cls}" href="form.html?room=${room.id}&project=${encodeURIComponent(project.id)}">
        <span class="room-no">${room.id}</span>
        <span class="room-main">
          <strong>${esc(room.roomNo)}</strong>
          <span class="sub" style="display:block;">${esc(room.system)} · ${esc(where)} · Phase ${esc(room.phase.replace(/\n/g, ' '))}</span>
          ${adminComment ? `<span style="display:block;font-size:12.5px;color:#b06000;margin-top:2px;">管理員：${esc(adminComment)}</span>` : ''}
          <span class="row" style="margin-top:4px;gap:4px;">${statusChip}${cmtChip}</span>
        </span>
      </a>`;
  }

  function render() {
    const p = project;
    const st = S.projectStats(p);
    const pct = Math.round((st.done / st.total) * 100);
    const isActive = p.id === data.activeProjectId;
    const canSubmit = p.status === 'draft' || p.status === 'returned';
    document.getElementById('navReport').href = `report.html?project=${encodeURIComponent(p.id)}`;

    const pagesHTML = CFG.PAGES.map(page => {
      const done = page.rooms.filter(r => p.entries[r.id]).length;
      return `
        <div class="card">
          <div class="row-between" style="margin-bottom:6px;">
            <h2 style="margin:0;">第 ${page.pageNo} 頁 · ${esc(page.areaLabel.replace('位置', '').trim())}</h2>
            <span class="chip ${done === page.rooms.length ? 'chip-ok' : ''}">${done} / ${page.rooms.length}</span>
          </div>
          <div class="room-list">${page.rooms.map(roomItemHTML).join('')}</div>
        </div>`;
    }).join('');

    const historyHTML = (p.history || []).length ? `
      <div class="card">
        <h2>專案歷程</h2>
        <ul class="history-list">
          ${[...p.history].reverse().map(h => `
            <li>
              <strong>${esc(h.action)}</strong>
              <span class="sub"> · ${esc(h.by || '')} · ${esc(S.fmtDateTime(h.at))}</span>
              ${h.note ? `<div class="sub">${esc(h.note)}</div>` : ''}
            </li>`).join('')}
        </ul>
      </div>` : '';

    app.innerHTML = `
      ${adminMessageError ? `<div class="banner banner-bad">${esc(adminMessageError)}</div>` : ''}

      <div class="card card-head">
        <div class="row-between" style="align-items:flex-start;">
          <div>
            <h1>${esc(p.name)}</h1>
            <div class="proj-meta" style="margin-bottom:0;">
              <span>創建日期：${esc(S.fmtDateShort(p.createdDate))}</span>
              <span>巡查人員：${esc(p.inspector || '-')}</span>
              <span>${esc(p.contractorOrg || '')}</span>
            </div>
          </div>
          <span class="status-badge ${S.statusClass(p.status)}">${esc(S.statusLabel(p.status))}</span>
        </div>

        <div class="stat-grid">
          <div class="stat"><b>${st.done}</b><span>已巡查</span></div>
          <div class="stat"><b>${st.total - st.done}</b><span>未巡查</span></div>
          <div class="stat"><b style="color:${st.issues ? 'var(--bad)' : 'inherit'}">${st.issues}</b><span>需跟進項目</span></div>
        </div>
        <div class="progress"><div style="width:${pct}%"></div></div>

        <div class="row" style="margin-top:16px;gap:8px;">
          <a class="btn btn-sm" href="report.html?project=${encodeURIComponent(p.id)}">預覽 PDF 報表</a>
          ${canSubmit ? `<button type="button" class="btn btn-sm" data-act="edit-meta">編輯資料</button>` : ''}
          ${(!isActive && p.status !== 'approved') ? `<button type="button" class="btn btn-sm" data-act="set-active">設為掃碼預設</button>` : '<span class="chip chip-accent">掃碼預設專案</span>'}
          <button type="button" class="btn btn-sm btn-danger" data-act="delete">刪除</button>
        </div>
      </div>

      ${statusBannerHTML()}
      ${pagesHTML}

      ${canSubmit ? `
        <div class="card">
          <h2>提交給管理員審批</h2>
          <p class="sub" style="margin-bottom:12px;">
            簽署確認後，此專案與完整 3 頁 PDF 報表會<strong>直接送至管理員審批中心</strong>（免複製長連結、免手動匯入）。
          </p>
          <button type="button" class="btn btn-primary btn-block" data-act="submit-modal">
            ${p.status === 'returned' ? '重新提交審批' : '提交審批'}
          </button>
        </div>` : ''}

      ${historyHTML}
    `;
  }

  function openEditMetaModal() {
    const p = project;
    modalRoot.innerHTML = `
      <div class="modal-bg" id="emBg">
        <div class="modal" role="dialog" aria-modal="true">
          <h2>編輯專案資料</h2>
          <div class="field">
            <label class="label">專案名稱</label>
            <input class="input input-box" id="emName" value="${esc(p.name)}" />
          </div>
          <div class="field">
            <label class="label">創建日期</label>
            <input class="input input-box" id="emDate" type="date" value="${esc(p.createdDate)}" />
          </div>
          <div class="field">
            <label class="label">預設巡查人員</label>
            <input class="input input-box" id="emInspector" value="${esc(p.inspector || '')}" />
          </div>
          <div class="field">
            <label class="label">承辦商名稱</label>
            <input class="input input-box" id="emOrg" value="${esc(p.contractorOrg || '')}" />
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" id="emCancel">取消</button>
            <button type="button" class="btn btn-primary" id="emSave">儲存</button>
          </div>
        </div>
      </div>`;

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('emCancel').addEventListener('click', close);
    document.getElementById('emBg').addEventListener('click', e => { if (e.target.id === 'emBg') close(); });
    document.getElementById('emSave').addEventListener('click', () => {
      p.name = document.getElementById('emName').value.trim() || p.name;
      p.createdDate = document.getElementById('emDate').value || p.createdDate;
      p.year = String(p.createdDate.slice(0, 4) || p.year);
      p.inspector = document.getElementById('emInspector').value.trim() || p.inspector;
      p.contractorOrg = document.getElementById('emOrg').value.trim() || p.contractorOrg;
      p.updatedAt = new Date().toISOString();
      S.save(data);
      S.setInspector(p.inspector);
      if (DS && DS.isConfigured()) DS.pushProject(p);
      close();
      document.title = `${p.name} · 消防泵房巡查`;
      render();
      S.toast('已更新專案資料');
    });
  }

  function openSubmitModal() {
    const p = project;
    const st = S.projectStats(p);
    const missingNames = st.missing.slice(0, 12).map(id => {
      const r = CFG.ALL_ROOMS.find(x => x.id === id);
      return r ? `#${r.id} ${r.roomNo}` : `#${id}`;
    });
    const missingBanner = st.missing.length ? `
      <div class="banner banner-warn">
        尚有 <b>${st.missing.length}</b> 間泵房未巡查：${esc(missingNames.join('、'))}${st.missing.length > 12 ? '…' : ''}
      </div>` : `<div class="banner banner-ok">全部 ${st.total} 間泵房已完成巡查。</div>`;

    modalRoot.innerHTML = `
      <div class="modal-bg" id="subBg">
        <div class="modal" role="dialog" aria-modal="true">
          <h2>提交審批</h2>
          ${missingBanner}
          <div class="field">
            <label class="label">承辦商名稱</label>
            <input class="input input-box" id="subOrg" value="${esc(p.contractorOrg || S.DEFAULT_CONTRACTOR)}" />
          </div>
          <div class="field">
            <label class="label">巡查人員姓名<span class="req">*</span></label>
            <input class="input input-box" id="subName" value="${esc(p.inspector || S.getInspector())}" />
          </div>
          <div class="field">
            <label class="label">給管理員的備註<span class="hint">選填</span></label>
            <textarea class="input input-box" id="subNote" placeholder="例如：已處理上次退回項目、特殊情況說明..."></textarea>
          </div>
          <div class="field">
            <div class="row-between" style="margin-bottom:6px;">
              <label class="label" style="margin:0;">承辦商簽署<span class="req">*</span></label>
              <button type="button" class="btn btn-sm btn-text" id="subClearSign">清除重寫</button>
            </div>
            <div id="subSignBox"></div>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" id="subCancel">取消</button>
            <button type="button" class="btn btn-primary" id="subConfirm">確認提交審批</button>
          </div>
        </div>
      </div>`;

    const pad = Sign.mount(document.getElementById('subSignBox'), { placeholder: '在此處手寫簽名（必填）' });
    if (p.submission?.sign) pad.setValue(p.submission.sign);

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('subClearSign').addEventListener('click', () => pad.clear());
    document.getElementById('subCancel').addEventListener('click', close);
    document.getElementById('subBg').addEventListener('click', e => { if (e.target.id === 'subBg') close(); });

    document.getElementById('subConfirm').addEventListener('click', async () => {
      const btn = document.getElementById('subConfirm');
      const name = document.getElementById('subName').value.trim();
      const org = document.getElementById('subOrg').value.trim() || S.DEFAULT_CONTRACTOR;
      const note = document.getElementById('subNote').value.trim();
      const sign = pad.getValue();
      if (!name) return alert('請填寫巡查人員姓名');
      if (!sign) return alert('請先簽名再提交');
      if (st.missing.length && !confirm(`尚有 ${st.missing.length} 間泵房未巡查，確定仍要提交審批嗎？`)) return;

      btn.disabled = true;
      btn.textContent = '提交中...';

      const nowIso = new Date().toISOString();
      p.contractorOrg = org;
      p.inspector = name;
      p.submitCount = (p.submitCount || 0) + 1;
      p.submission = { at: nowIso, name, org, note, sign };
      p.status = 'submitted';
      p.updatedAt = nowIso;
      if (!Array.isArray(p.history)) p.history = [];
      p.history.push({ at: nowIso, action: `提交審批（第 ${p.submitCount} 次）`, by: name, note });
      S.save(data);
      S.setInspector(name);

      let cloudOk = false;
      let cloudErr = '';
      if (DS && DS.isConfigured()) {
        const res = await DS.pushProject(p);
        cloudOk = Boolean(res.ok);
        cloudErr = res.error || '';
      }

      render();
      openSubmittedModal(cloudOk, cloudErr);
    });
  }

  function openSubmittedModal(cloudOk, cloudErr) {
    const p = project;
    const shortAdminUrl = new URL(`admin.html?review=${encodeURIComponent(p.id)}`, location.href).href;
    const msg = DS && DS.isConfigured()
      ? (cloudOk
          ? '專案已自動同步至雲端，管理員打開審批中心即可直接看到完整 3 頁 PDF 並簽名批核。'
          : `本機已提交成功（雲端同步暫時失敗：${cloudErr || '請檢查網路'}）。`)
      : '專案已直接送至本機管理員審批中心（若要跨手機／電腦自動同步，請於管理員設定頁啟用 Google Drive 雲端同步）。';

    modalRoot.innerHTML = `
      <div class="modal-bg" id="resBg">
        <div class="modal" role="dialog" aria-modal="true">
          <h2>已提交審批！</h2>
          <p class="sub" style="margin-bottom:14px;">${esc(msg)}</p>
          <div class="row" style="gap:8px;margin-bottom:10px;">
            <a class="btn btn-dark" href="admin.html?review=${encodeURIComponent(p.id)}" style="flex:1;">前往管理員檢視 PDF →</a>
            <button type="button" class="btn" id="btnCopyShortUrl">複製審批頁連結</button>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" id="resClose">完成</button>
          </div>
        </div>
      </div>`;

    document.getElementById('btnCopyShortUrl').addEventListener('click', async () => {
      if (await Share.copyText(shortAdminUrl)) S.toast('已複製審批頁連結');
    });
    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('resClose').addEventListener('click', close);
    document.getElementById('resBg').addEventListener('click', e => { if (e.target.id === 'resBg') close(); });
  }

  app.addEventListener('click', async e => {
    const actEl = e.target.closest('[data-act]');
    if (!actEl || !project) return;
    const act = actEl.dataset.act;

    if (act === 'submit-modal') {
      openSubmitModal();
    } else if (act === 'withdraw') {
      if (!confirm('確定要撤回修改嗎？專案會變回草稿狀態，需要重新提交審批。')) return;
      project.status = 'draft';
      project.updatedAt = new Date().toISOString();
      project.history.push({ at: project.updatedAt, action: '承辦商撤回修改', by: project.inspector, note: '' });
      S.save(data);
      if (DS && DS.isConfigured()) DS.pushProject(project);
      render();
      S.toast('已撤回，現在可以繼續修改');
    } else if (act === 'edit-meta') {
      openEditMetaModal();
    } else if (act === 'set-active') {
      S.setActive(data, project.id);
      render();
      S.toast('已設為掃碼預設專案');
    } else if (act === 'delete') {
      if (!confirm(`確定要刪除「${project.name}」及其全部巡查記錄？此操作無法復原。`)) return;
      const delId = project.id;
      data.projects = data.projects.filter(x => x.id !== delId);
      if (data.activeProjectId === delId) data.activeProjectId = data.projects[0]?.id || null;
      S.save(data);
      if (DS && DS.isConfigured()) {
        await Promise.race([DS.deleteRemoteProject(delId), new Promise(r => setTimeout(r, 1500))]);
      }
      location.href = 'index.html';
    }
  });

  init();
})();
