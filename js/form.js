/**
 * 單一泵房巡查表單（手機掃 QR Code 進入：form.html?room=12）
 */
(() => {
  const CFG = window.PUMP_ROOM_CONFIG;
  const S = window.Store;
  const esc = S.escapeHtml;
  const app = document.getElementById('app');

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
  const roundParam = params.get('round');
  const room = CFG.ALL_ROOMS.find(r => r.id === roomId);

  let data = S.load();
  let round = (roundParam && S.getRound(data, roundParam)) || S.ensureActiveRound(data);
  let draft = null;

  if (!room) {
    app.innerHTML = `
      <div class="card card-head">
        <h1>找不到此泵房</h1>
        <p class="sub">QR Code 網址不正確（room=${esc(params.get('room') || '')}）。</p>
        <p style="margin-top:14px;"><a class="btn btn-primary" href="index.html">返回總覽</a></p>
      </div>`;
    return;
  }

  const page = CFG.PAGES.find(p => p.pageNo === room.pageNo);
  const unitText = room.unitLines.filter(Boolean).join(' / ');

  function makeDraft() {
    const e = round.entries[room.id];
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
      inspector: S.getInspector(),
      readings: room.gauges.map(() => ''),
      readingCheck: room.readingMode === 'check' ? '✓' : '',
      readingNote: '',
      checks: [...room.defaultChecks],
      qty: { eLight: '', nLight: '' },
      remark: room.defaultRemark || ''
    };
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
          <span class="chip">本輪：${esc(round.title)}</span>
        </div>
      </div>`;
  }

  function roundNotice() {
    const thisMonth = S.monthTitle();
    const isEmpty = Object.keys(round.entries).length === 0;
    if (round.title.startsWith(thisMonth) || isEmpty) return '';
    return `
      <div class="banner banner-warn">
        目前記錄會存入「<b>${esc(round.title)}</b>」。如果這是新一個月的巡查，
        <button class="btn btn-sm" data-act="new-round" style="margin-left:4px;">開始 ${esc(thisMonth)} 新一輪</button>
      </div>`;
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
          <button type="button" class="btn btn-text btn-sm" data-act="defaults">還原標準設定</button>
        </div>
        <p class="sub" style="margin-bottom:12px;">已按此房間平時狀態預先選好，如有不同請點選更改。</p>
        ${qs}
      </div>`;
  }

  function renderForm() {
    const existing = round.entries[room.id];
    const doneBanner = existing ? `
      <div class="banner banner-ok">
        此房間已於 ${esc(existing.date)} ${esc(existing.time)} 提交。修改後再按「提交」即可更新。
      </div>` : '';

    app.innerHTML = `
      ${headerHTML()}
      ${roundNotice()}
      ${doneBanner}

      <div class="card">
        <h2>基本資料</h2>
        <div class="field">
          <label class="label">巡查人員<span class="req">*</span></label>
          <input class="input" data-f="inspector" value="${esc(draft.inspector)}" />
        </div>
        <div class="grid-2-datetime">
          <div class="field" style="margin-bottom:0;">
            <label class="label">日期<span class="req">*</span></label>
            <input class="input" type="date" data-f="date" value="${esc(draft.date)}" />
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

      <button type="button" class="btn btn-primary btn-block" data-act="submit">提交</button>
      <p class="row-between" style="margin-top:14px;">
        <a class="btn btn-text" href="index.html">← 返回總覽</a>
        <span class="sub">資料儲存在此裝置</span>
      </p>
    `;
  }

  function nextPendingRoom() {
    const list = CFG.ALL_ROOMS;
    const start = list.findIndex(r => r.id === room.id);
    for (let k = 1; k < list.length; k++) {
      const r = list[(start + k) % list.length];
      if (!round.entries[r.id]) return r;
    }
    return null;
  }

  function renderDone() {
    const st = S.roundStats(round);
    const next = nextPendingRoom();
    const pct = Math.round((st.done / st.total) * 100);
    const e = round.entries[room.id];
    const issues = (e.checks || []).map((v, i) => (S.isIssue(v) ? `${CFG.CHECK_COLUMNS[i].shortLabel}：${v}` : null)).filter(Boolean);

    app.innerHTML = `
      ${headerHTML()}
      <div class="card" style="text-align:center;padding:28px 18px;">
        <div style="width:56px;height:56px;border-radius:50%;background:var(--ok);color:#fff;font-size:30px;display:flex;align-items:center;justify-content:center;margin:0 auto 10px;">✓</div>
        <h1 style="font-size:20px;">已提交</h1>
        <p class="sub">#${room.id} ${esc(room.roomNo)} · ${esc(e.date)} ${esc(e.time)}</p>
        ${issues.length ? `<div class="banner banner-warn" style="margin-top:14px;text-align:left;">需跟進：${esc(issues.join('、'))}</div>` : ''}
        <div style="margin:18px 0 6px;" class="row-between"><span class="sub">本輪進度</span><b>${st.done} / ${st.total}</b></div>
        <div class="progress"><div style="width:${pct}%"></div></div>
      </div>

      ${next ? `
        <a class="card" href="form.html?room=${next.id}" style="display:block;text-decoration:none;color:inherit;">
          <p class="sub">下一間未巡查</p>
          <div class="row-between">
            <strong style="font-size:16px;">#${next.id} ${esc(next.roomNo)}</strong>
            <span class="btn btn-primary btn-sm">前往 →</span>
          </div>
          <p class="sub">${esc(next.system)} · ${esc([next.floor, next.roomType].filter(Boolean).join(' '))}</p>
        </a>` : `
        <div class="banner banner-ok">全部 ${st.total} 間已巡查完成，可到總覽生成 PDF 報表。</div>`}

      <div class="row" style="gap:10px;">
        <button class="btn" data-act="edit" style="flex:1;">修改此記錄</button>
        <a class="btn btn-primary" href="index.html" style="flex:1;">返回總覽</a>
      </div>
    `;
    window.scrollTo(0, 0);
  }

  function submit() {
    if (!draft.inspector.trim()) return alert('請填寫巡查人員');
    if (!draft.date) return alert('請選擇日期');
    if (!draft.time) return alert('請填寫時間');
    if (room.readingMode === 'gauges') {
      const empty = room.gauges.filter((_, i) => !String(draft.readings[i]).trim()).length;
      if (empty && !confirm(`有 ${empty} 個壓力讀數未填寫，仍要提交嗎？`)) return;
    }

    data = S.load();
    round = S.getRound(data, round.id) || S.ensureActiveRound(data);
    round.entries[room.id] = { ...draft, submittedAt: new Date().toISOString() };
    S.save(data);
    S.setInspector(draft.inspector.trim());
    renderDone();
  }

  // 事件
  app.addEventListener('input', e => {
    const el = e.target;
    const f = el.dataset.f;
    if (!f) return;
    if (f === 'reading') draft.readings[Number(el.dataset.i)] = el.value;
    else if (f === 'qty') draft.qty[el.dataset.k] = el.value;
    else if (f === 'readingCheck') draft.readingCheck = el.checked ? '✓' : '';
    else draft[f] = el.value;
  });

  app.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.f === 'readingCheck') draft.readingCheck = el.checked ? '✓' : '';
  });

  app.addEventListener('click', e => {
    const segBtn = e.target.closest('[data-f="check"]');
    if (segBtn) {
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

    if (act === 'now') {
      draft.time = S.nowHHMM();
      app.querySelector('[data-f="time"]').value = draft.time;
    } else if (act === 'chip') {
      const v = actEl.dataset.v;
      if (!draft.remark.includes(v)) draft.remark = draft.remark ? `${draft.remark} ${v}` : v;
      app.querySelector('[data-f="remark"]').value = draft.remark;
    } else if (act === 'defaults') {
      draft.checks = [...room.defaultChecks];
      renderForm();
    } else if (act === 'submit') {
      submit();
    } else if (act === 'edit') {
      draft = makeDraft();
      renderForm();
      window.scrollTo(0, 0);
    } else if (act === 'new-round') {
      const r = S.newRound();
      data.rounds.unshift(r);
      data.activeRoundId = r.id;
      S.save(data);
      round = r;
      draft = makeDraft();
      renderForm();
      S.toast(`已開始「${r.title}」新一輪巡查`);
    }
  });

  document.title = `#${room.id} ${room.roomNo} · 泵房巡查`;
  draft = makeDraft();
  renderForm();
})();
