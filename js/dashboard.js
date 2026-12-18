/**
 * 總覽頁：本輪進度、45 間泵房狀態、歷史記錄（輪次）管理
 */
(() => {
  const CFG = window.PUMP_ROOM_CONFIG;
  const S = window.Store;
  const esc = S.escapeHtml;
  const app = document.getElementById('app');

  let data = S.load();
  let round = S.ensureActiveRound(data);

  function fmtDate(iso) {
    if (!iso) return '';
    const [, m, d] = iso.split('-');
    return `${Number(m)}/${Number(d)}`;
  }

  function roomItem(room) {
    const e = round.entries[room.id];
    const issueCount = e ? (e.checks || []).filter(S.isIssue).length : 0;
    const cls = e ? (issueCount ? 'issue' : 'done') : '';
    const where = [room.floor, room.roomType].filter(Boolean).join(' ');
    const status = e
      ? `<span class="chip ${issueCount ? 'chip-bad' : 'chip-ok'}">${issueCount ? `${issueCount} 項跟進` : '✓'} ${fmtDate(e.date)} ${esc(e.time)}</span>`
      : '<span class="chip">未巡查</span>';
    return `
      <a class="room-item ${cls}" href="form.html?room=${room.id}">
        <span class="room-no">${room.id}</span>
        <span class="room-main">
          <strong>${esc(room.roomNo)}</strong>
          <span class="sub" style="display:block;">${esc(room.system)} · ${esc(where)} · Phase ${esc(room.phase.replace(/\n/g, ' '))}</span>
        </span>
        ${status}
      </a>`;
  }

  function render() {
    const st = S.roundStats(round);
    const pct = Math.round((st.done / st.total) * 100);
    document.getElementById('navReport').href = `report.html?round=${encodeURIComponent(round.id)}`;

    const options = data.rounds.map(r => {
      const s = S.roundStats(r);
      return `<option value="${esc(r.id)}" ${r.id === round.id ? 'selected' : ''}>${esc(r.title)}（${s.done}/${s.total}）</option>`;
    }).join('');

    const pagesHTML = CFG.PAGES.map(page => {
      const done = page.rooms.filter(r => round.entries[r.id]).length;
      return `
        <div class="card">
          <div class="row-between" style="margin-bottom:6px;">
            <h2 style="margin:0;">第 ${page.pageNo} 頁 · ${esc(page.areaLabel.replace('位置', '').trim())}</h2>
            <span class="chip ${done === page.rooms.length ? 'chip-ok' : ''}">${done} / ${page.rooms.length}</span>
          </div>
          <div class="room-list">${page.rooms.map(roomItem).join('')}</div>
        </div>`;
    }).join('');

    app.innerHTML = `
      <div class="card card-head">
        <h1>香港理工大學消防系統巡查泵房記錄</h1>
        <p class="sub">RNB Engineering Hong Kong Limited 創基工程 · Fire Protection System Pump House Inspection</p>

        <div class="row" style="margin-top:16px;">
          <label class="sub" for="roundSel">巡查輪次</label>
          <select id="roundSel" class="round-select">${options}</select>
          <button class="btn btn-sm" data-act="new">＋ 新一輪</button>
          <button class="btn btn-sm btn-text" data-act="rename">改名</button>
          <button class="btn btn-sm btn-text" data-act="delete">刪除</button>
        </div>

        <div class="stat-grid">
          <div class="stat"><b>${st.done}</b><span>已巡查</span></div>
          <div class="stat"><b>${st.total - st.done}</b><span>未巡查</span></div>
          <div class="stat"><b style="color:${st.issues ? 'var(--bad)' : 'inherit'}">${st.issues}</b><span>需跟進項目</span></div>
        </div>
        <div class="progress"><div style="width:${pct}%"></div></div>

        <div class="row" style="margin-top:16px;gap:10px;">
          <a class="btn btn-primary" href="report.html?round=${encodeURIComponent(round.id)}" style="flex:1;">生成 PDF 報表</a>
          <a class="btn" href="qr.html" style="flex:1;">列印 QR Code</a>
        </div>
      </div>

      <div class="banner banner-info">
        掃描泵房 QR Code 後填寫的記錄，會存入目前選取的輪次「<b>${esc(round.title)}</b>」。
        資料暫時儲存在這部裝置的瀏覽器內，請用同一部手機巡查全部泵房（或用下方匯出 / 匯入合併）。
      </div>

      ${pagesHTML}

      <div class="card">
        <h2>資料管理</h2>
        <div class="row">
          <button class="btn btn-sm" data-act="export">匯出全部資料 (JSON)</button>
          <button class="btn btn-sm" data-act="import">匯入 / 合併資料</button>
          <button class="btn btn-sm btn-text" data-act="sample">載入原 PDF 示範記錄</button>
        </div>
      </div>
    `;
  }

  app.addEventListener('change', e => {
    if (e.target.id === 'roundSel') {
      data.activeRoundId = e.target.value;
      S.save(data);
      round = S.getRound(data, data.activeRoundId);
      render();
    }
  });

  app.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;

    if (act === 'new') {
      const title = prompt('新一輪巡查名稱：', S.monthTitle());
      if (!title) return;
      const r = S.newRound(title.trim());
      data.rounds.unshift(r);
      data.activeRoundId = r.id;
      S.save(data);
      round = r;
      render();
      S.toast(`已建立「${r.title}」`);
    } else if (act === 'rename') {
      const title = prompt('輪次名稱：', round.title);
      if (!title) return;
      round.title = title.trim();
      const y = title.match(/(20\d{2})/);
      if (y) round.year = y[1];
      S.save(data);
      render();
    } else if (act === 'delete') {
      if (!confirm(`確定刪除「${round.title}」及其全部巡查記錄？此操作無法復原。`)) return;
      data.rounds = data.rounds.filter(r => r.id !== round.id);
      data.activeRoundId = null;
      round = S.ensureActiveRound(data);
      S.save(data);
      render();
    } else if (act === 'export') {
      const d = new Date().toISOString().slice(0, 10);
      S.download(JSON.stringify(data, null, 2), `pump-room-data-${d}.json`, 'application/json');
    } else if (act === 'import') {
      document.getElementById('importFile').click();
    } else if (act === 'sample') {
      if (S.getRound(data, 'round-sample-2026-10')) {
        data.activeRoundId = 'round-sample-2026-10';
      } else {
        const r = S.createSampleRound();
        data.rounds.push(r);
        data.activeRoundId = r.id;
      }
      S.save(data);
      round = S.getRound(data, data.activeRoundId);
      render();
      S.toast('已載入原 PDF 示範記錄');
    }
  });

  document.getElementById('importFile').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const res = S.mergeImport(data, JSON.parse(reader.result));
        data = S.load();
        round = S.ensureActiveRound(data);
        render();
        S.toast(`匯入完成：新增 ${res.added} 輪、合併 ${res.merged} 輪`);
      } catch (err) {
        alert('檔案格式不正確');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  render();
})();
