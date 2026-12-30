/**
 * 45 間泵房專屬 QR Code 產生與 A4 貼紙列印頁
 */
(() => {
  const CFG = window.PUMP_ROOM_CONFIG;
  const S = window.Store;
  const QR = window.QRCode;
  const esc = S.escapeHtml;

  const BASE_URL_KEY = 'pumpqr_base_url';
  const DEFAULT_LIVE_URL = 'https://hiulungchu-art.github.io/pump-room-qr/';
  const grid = document.getElementById('qrGrid');
  const baseUrlInput = document.getElementById('baseUrlInput');
  const fileWarn = document.getElementById('fileProtoWarn');
  const summaryEl = document.getElementById('selectionSummary');

  let activeZone = 'all';
  let searchQuery = '';
  const selectedIds = new Set(CFG.ALL_ROOMS.map(r => r.id));

  function detectBaseUrl() {
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      return location.href.replace(/[^/]*(\?.*)?(#.*)?$/, '');
    }
    return DEFAULT_LIVE_URL;
  }

  function normalizeBase(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return detectBaseUrl();
    return trimmed.endsWith('/') ? trimmed : trimmed + '/';
  }

  function initBaseUrl() {
    const saved = localStorage.getItem(BASE_URL_KEY);
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      baseUrlInput.value = saved || detectBaseUrl();
      fileWarn.classList.add('hidden');
    } else {
      baseUrlInput.value = saved || DEFAULT_LIVE_URL;
      fileWarn.classList.remove('hidden');
    }
  }

  function roomTargetUrl(roomId) {
    return `${normalizeBase(baseUrlInput.value)}form.html?room=${roomId}`;
  }

  function filteredRooms() {
    const q = searchQuery.trim().toLowerCase();
    return CFG.ALL_ROOMS.filter(r => {
      if (activeZone !== 'all' && String(r.pageNo) !== activeZone) return false;
      if (!q) return true;
      const hay = `${r.id} ${r.phase} ${r.roomNo} ${r.system} ${r.floor} ${r.roomType}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function updateSummary() {
    const visible = filteredRooms();
    const selVisible = visible.filter(r => selectedIds.has(r.id)).length;
    const pages = Math.max(1, Math.ceil(selVisible / 12));
    summaryEl.textContent = `目前顯示 ${visible.length} 間，已勾選 ${selVisible} 間列印（A4 直向每頁 12 張，約 ${pages} 頁）`;
    document.getElementById('btnPrintQr').textContent = `列印已選 QR 貼紙（${selVisible} 張）`;
    document.getElementById('btnPrintQr').disabled = selVisible === 0;
  }

  function render() {
    const rooms = filteredRooms();
    if (rooms.length === 0) {
      grid.innerHTML = `<div class="card no-print" style="grid-column:1/-1;text-align:center;color:var(--muted);">找不到符合條件的泵房</div>`;
      updateSummary();
      return;
    }

    grid.innerHTML = rooms.map(room => {
      const url = roomTargetUrl(room.id);
      const checked = selectedIds.has(room.id);
      const phase = room.phase.replace(/\n/g, ' ');
      const where = [room.floor, room.roomType].filter(Boolean).join(' ');
      let svg = '';
      try {
        svg = QR.toSVG(url, { ecc: 'M', border: 3 });
      } catch (err) {
        svg = '<div style="font-size:12px;color:var(--bad);">網址過長無法產生 QR</div>';
      }

      return `
        <article class="qr-card ${checked ? '' : 'unselected'}" data-room="${room.id}">
          <input type="checkbox" class="qr-pick no-print" data-pick="${room.id}" ${checked ? 'checked' : ''} title="勾選列印此張" />
          <div class="qr-card-top">
            <div class="qr-org">PolyU 消防泵房巡查 · Phase ${esc(phase)}</div>
            <div class="qr-room-title">#${room.id}　${esc(room.roomNo)}</div>
            <div class="qr-room-sub">${esc(room.system)}${room.system && where ? ' · ' : ''}${esc(where)}</div>
          </div>
          <div class="qr-svg-box">${svg}</div>
          <div class="qr-footer-note">掃描填寫巡查記錄</div>
          <div class="qr-url-preview no-print">${esc(url)}</div>
          <div class="qr-card-actions no-print">
            <a class="btn btn-sm btn-primary" href="form.html?room=${room.id}">測試表單</a>
            <button type="button" class="btn btn-sm" data-dl-svg="${room.id}">下載 SVG</button>
          </div>
        </article>`;
    }).join('');

    updateSummary();
  }

  baseUrlInput.addEventListener('input', () => {
    localStorage.setItem(BASE_URL_KEY, baseUrlInput.value.trim());
    render();
  });

  document.getElementById('btnAutoUrl').addEventListener('click', () => {
    const auto = detectBaseUrl();
    baseUrlInput.value = auto;
    localStorage.setItem(BASE_URL_KEY, auto);
    render();
    S.toast('已重設網址');
  });

  document.getElementById('zoneFilter').addEventListener('click', e => {
    const btn = e.target.closest('[data-zone]');
    if (!btn) return;
    activeZone = btn.dataset.zone;
    document.querySelectorAll('#zoneFilter .pill-btn').forEach(b => b.classList.toggle('active', b === btn));
    render();
  });

  document.getElementById('qrSearch').addEventListener('input', e => {
    searchQuery = e.target.value;
    render();
  });

  document.getElementById('btnSelectVisible').addEventListener('click', () => {
    filteredRooms().forEach(r => selectedIds.add(r.id));
    render();
  });

  document.getElementById('btnDeselectVisible').addEventListener('click', () => {
    filteredRooms().forEach(r => selectedIds.delete(r.id));
    render();
  });

  grid.addEventListener('change', e => {
    const cb = e.target.closest('[data-pick]');
    if (!cb) return;
    const id = Number(cb.dataset.pick);
    if (cb.checked) selectedIds.add(id);
    else selectedIds.delete(id);
    const card = cb.closest('.qr-card');
    if (card) card.classList.toggle('unselected', !cb.checked);
    updateSummary();
  });

  grid.addEventListener('click', e => {
    const dlBtn = e.target.closest('[data-dl-svg]');
    if (!dlBtn) return;
    const id = Number(dlBtn.dataset.dlSvg);
    const room = CFG.ALL_ROOMS.find(r => r.id === id);
    if (!room) return;
    const svg = QR.toSVG(roomTargetUrl(id), { ecc: 'M', border: 4 });
    S.download(svg, `QR-${String(id).padStart(2, '0')}-${room.roomNo}.svg`, 'image/svg+xml;charset=utf-8');
  });

  document.getElementById('btnPrintQr').addEventListener('click', () => window.print());

  initBaseUrl();
  render();
})();
