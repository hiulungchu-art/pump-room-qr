/**
 * 單一泵房巡查表單（手機掃 QR Code 進入：form.html?room=12）
 * 網址不含專案 ID，避免已列印的 QR Code 失效；自動存入目前預設專案
 */
(() => {
  const CFG = window.PUMP_ROOM_CONFIG;
  const S = window.Store;
  const DS = window.DriveSync;
  const esc = S.escapeHtml;
  const app = document.getElementById('app');
  let dirty = false;

  const OPTS = [
    { v: '✓', t: '良好', cls: 'on-ok' },
    { v: '---', t: '不適用', cls: 'on-na' },
    { v: 'L', t: '遺失', cls: 'on-bad' },
    { v: 'R', t: '維修', cls: 'on-bad' },
    { v: 'X', t: '更換', cls: 'on-bad' },
    { v: 'S', t: '建議加', cls: 'on-warn' }
  ];

  const params = new URLSearchParams(location.search);
  const roomId = Number(params.get('room'));
  const room = CFG.ALL_ROOMS.find(r => r.id === roomId);

  let data = S.load();
  let project = S.resolveProject(data, params.get('project'));
  let draft = null;

  if (!room) {
    app.innerHTML = `
      <div class="card card-head">
        <h1>找不到此泵房</h1>
        <p class="sub">QR Code 網址不正確（room=${esc(params.get('room') || '')}）。</p>
        <p style="margin-top:14px;"><a class="btn btn-primary" href="index.html">返回專案列表</a></p>
      </div>`;
    return;
  }

  if (!project) {
    const today = S.todayISO();
    const autoName = S.monthTitle(today);
    app.innerHTML = `
      <div class="card card-head">
        <p class="sub">香港理工大學 · 消防系統巡查泵房記錄</p>
        <h1>#${room.id}　${esc(room.roomNo)}</h1>
        <p class="sub" style="margin-top:8px;">此裝置尚未建立任何巡查專案，請先建立專案再填寫。</p>
        <div class="row" style="margin-top:16px;gap:10px;">
          <button type="button" class="btn btn-primary" id="btnQuickCreate" style="flex:1;">立即建立「${esc(autoName)}」</button>
          <a class="btn" href="index.html">返回主頁</a>
        </div>
      </div>`;
    document.getElementById('btnQuickCreate').addEventListener('click', () => {
      const p = S.newProject({ name: autoName, createdDate: today });
      data.projects.unshift(p);
      data.activeProjectId = p.id;
      S.save(data);
      project = p;
      draft = makeDraft();
      renderForm();
      S.toast(`已建立「${p.name}」`);
    });
    return;
  }

  const page = CFG.PAGES.find(p => p.pageNo === room.pageNo);
  const unitText = room.unitLines.filter(Boolean).join(' / ');

  function makeDraft() {
    const e = project.entries[room.id];
    if (e) {
      return JSON.parse(JSON.stringify({
        ...e,
        readings: room.gauges.map((_, i) => (e.readings && e.readings[i]) || ''),
        qty: { eLight: e.qty?.eLight || '', nLight: e.qty?.nLight || '' }
      }));
    }
    return {
      date: S.todayISO(),
      time: S.nowHHMM(),
      inspector: project.inspector || S.getInspector(),
      readings: room.gauges.map(() => ''),
      readingCheck: room.readingMode === 'check' ? '✓' : '',
      readingNote: '',
      checks: [...room.defaultChecks],
      qty: { eLight: '', nLight: '' },
      remark: room.defaultRemark || ''
    };
  }

  function isLocked() {
    return project.status === 'submitted' || project.status === 'approved';
  }

  function headerHTML() {
    const phase = room.phase.replace(/\n/g, ' ');
    const where = [room.floor, room.roomType].filter(Boolean).join(' ');
    return `
      <div class="card card-head">
        <p class="sub">香港理工大學 · 消防系統巡查泵房記錄</p>
        <h1 style="margin-top:6px;">#${room.id}　${esc(room.roomNo)}</h1>
        <p style="margin:2px 0 10px;font-size:15px;">${esc(room.system)}${room.system && where ? ' · ' : ''}${esc(where)}</p>
        <div class="row">
          <span class="chip chip-accent">Phase ${esc(phase)}</span>
          <span class="chip">${esc(page.areaLabel.replace('位置', '').trim())}</span>
          <span class="chip">報表第 ${room.pageNo} 頁</span>
          <span class="status-badge ${S.statusClass(project.status)}">${esc(S.statusLabel(project.status))}</span>
        </div>
      </div>`;
  }

  function projectSwitchBarHTML() {
    const selectable = data.projects.filter(p => p.status !== 'approved' || p.id === project.id);
    const opts = selectable.map(p =>
      `<option value="${esc(p.id)}" ${p.id === project.id ? 'selected' : ''}>${esc(p.name)}（${esc(S.statusLabel(p.status))}）</option>`
    ).join('');
    return `
      <div class="card" style="padding:12px 14px;">
        <div class="row" style="gap:8px;flex-wrap:nowrap;">
          <label class="sub" for="projSel" style="white-space:nowrap;">存入專案</label>
          <select id="projSel" class="round-select" style="flex:1;min-width:0;">${opts}</select>
          <a class="btn btn-sm" href="index.html">＋新增</a>
        </div>
      </div>`;
  }

  function statusNoticesHTML() {
    const parts = [];
    if (project.status === 'submitted') {
      parts.push(`<div class="banner banner-info">此專案已提交審批，目前無法修改。如需更改，請先到專案頁「撤回修改」。</div>`);
    } else if (project.status === 'approved') {
      parts.push(`<div class="banner banner-ok">此專案已由管理員批核，內容已鎖定唯讀。</div>`);
    }
    const adminComment = project.review?.comments?.[room.id];
    if (project.status === 'returned' && adminComment) {
      parts.push(`<div class="banner banner-warn"><strong>管理員備註：</strong>${esc(adminComment)}</div>`);
    }
    const existing = project.entries[room.id];
    if (existing && !isLocked()) {
      parts.push(`<div class="banner banner-ok">此房間已於 ${esc(existing.date)} ${esc(existing.time)} 記錄。修改後再按「提交」即可更新。</div>`);
    }
    return parts.join('');
  }

  function readingsHTML() {
    if (room.readingMode === 'check') {
      return `
        <div class="card">
          <h2>巡查確認</h2>
          <label class="toggle-check">
            <input type="checkbox" data-f="readingCheck" ${draft.readingCheck === '✓' ? 'checked' : ''} />
            <span>已巡查此房間（報表顯示 ✓）</span>
          </label>
          <div class="field" style="margin-top:14px;">
            <label class="label">讀數備註<span class="hint">選填</span></label>
            <input class="input" data-f="readingNote" value="${esc(draft.readingNote)}" placeholder="一般留空" />
          </div>
        </div>`;
    }

    const fields = room.gauges.map((g, i) => {
      const label = g.label.replace(/\u00a0+/g, ' ').trim();
      return `
        <div class="field" style="margin-bottom:0;">
          <label class="label">${esc(label)}${g.hasDN ? '<span class="hint">DN 下游</span>' : ''}</label>
          <input class="input input-box" type="text" inputmode="decimal" data-f="reading" data-i="${i}"
                 value="${esc(draft.readings[i])}" placeholder="讀數" />
        </div>`;
    }).join('');

    const noteField = room.gauges.length <= 3 ? `
      <div class="field" style="margin-top:16px;">
        <label class="label">讀數備註<span class="hint">選填，例如 Priming valve close</span></label>
        <input class="input" data-f="readingNote" value="${esc(draft.readingNote)}" />
      </div>` : '';

    return `
      <div class="card">
        <h2>壓力錶讀數 <span class="sub" style="font-weight:400;">${esc(unitText)}</span></h2>
        <div class="grid-2">${fields}</div>
        ${noteField}
      </div>`;
  }

  function checksHTML() {
    const qs = CFG.CHECK_COLUMNS.map((col, i) => {
      const val = draft.checks[i];
      const btns = OPTS.map(o => `
        <button type="button" data-f="check" data-i="${i}" data-v="${esc(o.v)}" class="${val === o.v ? o.cls : ''}">
          <b>${esc(o.v)}</b><small>${o.t}</small>
        </button>`).join('');
      const qty = col.hasQty ? `
        <div class="qty-row">數量<span>（選填，如 /1）</span>
          <input class="input input-box" data-f="qty" data-k="${col.key}" value="${esc(draft.qty[col.key])}" />
        </div>` : '';
      return `
        <div class="q">
          <div class="q-title"><span>${i + 1}. ${esc(col.shortLabel)}</span></div>
          <div class="seg">${btns}</div>
          ${qty}
        </div>`;
    }).join('');

    return `
      <div class="card">
        <div class="row-between" style="margin-bottom:10px;">
          <h2 style="margin:0;">檢查項目</h2>
          ${isLocked() ? '' : '<button type="button" class="btn btn-text btn-sm" data-act="defaults">還原標準設定</button>'}
        </div>
        <p class="sub" style="margin-bottom:12px;">已按此房間平時狀態預先選好，如有不同請點選更改。</p>
        ${qs}
      </div>`;
  }

  function renderForm() {
    const locked = isLocked();
    app.innerHTML = `
      ${headerHTML()}
      ${projectSwitchBarHTML()}
      ${statusNoticesHTML()}

      <fieldset ${locked ? 'disabled' : ''}>
        <div class="card">
          <h2>基本資料</h2>
          <div class="field">
            <label class="label">巡查人員<span class="req">*</span></label>
            <input class="input" data-f="inspector" value="${esc(draft.inspector)}" />
          </div>
          <div class="grid-2-datetime">
            <div class="field" style="margin-bottom:0;">
              <label class="label">檢查日期<span class="req">*</span></label>
              <input class="input" type="date" data-f="date" value="${esc(draft.date)}" />
              <div class="sub" style="margin-top:4px;font-size:12px;">專案創建日期：${esc(S.fmtDateShort(project.createdDate))}</div>
            </div>
            <div class="field" style="margin-bottom:0;">
              <label class="label">時間<span class="req">*</span></label>
              <div class="row" style="flex-wrap:nowrap;">
                <input class="input" type="time" data-f="time" value="${esc(draft.time)}" style="flex:1;min-width:0;" />
                <button type="button" class="btn btn-sm" data-act="now">現在</button>
              </div>
            </div>
          </div>
        </div>

        ${readingsHTML()}
        ${checksHTML()}

        <div class="card">
          <h2>其他備註</h2>
          <input class="input" data-f="remark" value="${esc(draft.remark)}" placeholder="例如 A1 key、異常情況說明" />
          <div class="row" style="margin-top:10px;">
            <button type="button" class="btn btn-sm" data-act="chip" data-v="A1 key">+ A1 key</button>
          </div>
        </div>
      </fieldset>

      ${locked ? '' : '<button type="button" class="btn btn-primary btn-block" data-act="submit">儲存此泵房記錄</button>'}
      <p class="row-between" style="margin-top:14px;">
        <a class="btn btn-text" href="project.html?id=${encodeURIComponent(project.id)}">← 返回專案</a>
        <span class="sub">${DS && DS.isConfigured() ? '雲端自動同步' : '本機儲存'}</span>
      </p>
    `;
  }

  function nextPendingRoom() {
    const list = CFG.ALL_ROOMS;
    const start = list.findIndex(r => r.id === room.id);
    for (let k = 1; k < list.length; k++) {
      const r = list[(start + k) % list.length];
      if (!project.entries[r.id]) return r;
    }
    return null;
  }

  function renderDone() {
    const st = S.projectStats(project);
    const next = nextPendingRoom();
    const pct = Math.round((st.done / st.total) * 100);
    const e = project.entries[room.id];
    const issues = (e.checks || []).map((v, i) => (S.isIssue(v) ? `${CFG.CHECK_COLUMNS[i].shortLabel}：${v}` : null)).filter(Boolean);

    app.innerHTML = `
      ${headerHTML()}
      <div class="card" style="text-align:center;padding:28px 18px;">
        <div style="width:56px;height:56px;border-radius:50%;background:var(--ok);color:#fff;font-size:30px;display:flex;align-items:center;justify-content:center;margin:0 auto 10px;">✓</div>
        <h1 style="font-size:20px;">已儲存</h1>
        <p class="sub">#${room.id} ${esc(room.roomNo)} · ${esc(e.date)} ${esc(e.time)}</p>
        <p class="sub">專案：${esc(project.name)}</p>
        ${issues.length ? `<div class="banner banner-warn" style="margin-top:14px;text-align:left;">需跟進：${esc(issues.join('、'))}</div>` : ''}
        <div style="margin:18px 0 6px;" class="row-between"><span class="sub">專案進度</span><b>${st.done} / ${st.total}</b></div>
        <div class="progress"><div style="width:${pct}%"></div></div>
      </div>

      ${next ? `
        <a class="card" href="form.html?room=${next.id}&project=${encodeURIComponent(project.id)}" style="display:block;text-decoration:none;color:inherit;">
          <p class="sub">下一間未巡查</p>
          <div class="row-between">
            <strong style="font-size:16px;">#${next.id} ${esc(next.roomNo)}</strong>
            <span class="btn btn-primary btn-sm">前往 →</span>
          </div>
          <p class="sub">${esc(next.system)} · ${esc([next.floor, next.roomType].filter(Boolean).join(' '))}</p>
        </a>` : `
        <div class="banner banner-ok">全部 ${st.total} 間已巡查完成，請返回專案頁按「提交審批」。</div>`}

      <div class="row" style="gap:10px;">
        <button type="button" class="btn" data-act="edit" style="flex:1;">修改此記錄</button>
        <a class="btn btn-primary" href="project.html?id=${encodeURIComponent(project.id)}" style="flex:1;">返回專案</a>
      </div>
    `;
    window.scrollTo(0, 0);
  }

  function submit() {
    if (isLocked()) return;
    if (!draft.inspector.trim()) return alert('請填寫巡查人員');
    if (!draft.date) return alert('請選擇檢查日期');
    if (!draft.time) return alert('請填寫時間');
    if (room.readingMode === 'gauges') {
      const empty = room.gauges.filter((_, i) => !String(draft.readings[i]).trim()).length;
      if (empty && !confirm(`有 ${empty} 個壓力讀數未填寫，仍要儲存嗎？`)) return;
    }

    data = S.load();
    project = S.getProject(data, project.id) || S.resolveProject(data);
    if (!project || isLocked()) {
      alert('專案狀態已變更，請重新整理頁面。');
      return;
    }
    project.entries[room.id] = { ...draft, submittedAt: new Date().toISOString() };
    project.updatedAt = new Date().toISOString();
    S.save(data);
    S.setInspector(draft.inspector.trim());
    dirty = false;
    if (DS && DS.isConfigured()) DS.pushProject(project);
    renderDone();
  }

  // 事件
  app.addEventListener('change', e => {
    const el = e.target;
    if (el.id === 'projSel') {
      const chosen = S.getProject(data, el.value);
      if (!chosen) return;
      project = chosen;
      S.setActive(data, chosen.id);
      draft = makeDraft();
      renderForm();
      S.toast(`已切換至「${chosen.name}」`);
      return;
    }
    if (el.dataset.f === 'readingCheck') draft.readingCheck = el.checked ? '✓' : '';
  });

  app.addEventListener('input', e => {
    const el = e.target;
    const f = el.dataset.f;
    if (!f) return;
    dirty = true;
    if (f === 'reading') draft.readings[Number(el.dataset.i)] = el.value;
    else if (f === 'qty') draft.qty[el.dataset.k] = el.value;
    else if (f === 'readingCheck') draft.readingCheck = el.checked ? '✓' : '';
    else draft[f] = el.value;
  });

  app.addEventListener('click', e => {
    const segBtn = e.target.closest('[data-f="check"]');
    if (segBtn && !isLocked()) {
      const i = Number(segBtn.dataset.i);
      draft.checks[i] = segBtn.dataset.v;
      const opt = OPTS.find(o => o.v === segBtn.dataset.v);
      segBtn.parentElement.querySelectorAll('button').forEach(b => { b.className = ''; });
      segBtn.className = opt.cls;
      return;
    }

    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    const act = actEl.dataset.act;

    if (act === 'now' && !isLocked()) {
      draft.time = S.nowHHMM();
      app.querySelector('[data-f="time"]').value = draft.time;
    } else if (act === 'chip' && !isLocked()) {
      const v = actEl.dataset.v;
      if (!draft.remark.includes(v)) draft.remark = draft.remark ? `${draft.remark} ${v}` : v;
      app.querySelector('[data-f="remark"]').value = draft.remark;
    } else if (act === 'defaults' && !isLocked()) {
      draft.checks = [...room.defaultChecks];
      renderForm();
    } else if (act === 'submit') {
      submit();
    } else if (act === 'edit') {
      draft = makeDraft();
      renderForm();
      window.scrollTo(0, 0);
    }
  });

  document.title = `#${room.id} ${room.roomNo} · 泵房巡查`;
  draft = makeDraft();
  renderForm();
  if (DS && DS.isConfigured()) {
    DS.pullProjects().then(res => {
      if (res.ok && res.changed && !dirty) {
        data = S.load();
        project = S.resolveProject(data, params.get('project')) || project;
        draft = makeDraft();
        renderForm();
      }
    });
  }
})();
