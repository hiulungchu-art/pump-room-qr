/**
 * 單張 A4 網站入口 QR 海報（掃描後進入首頁，直接於「繼續巡查」點選泵房）
 */
(() => {
  const S = window.Store;
  const QR = window.QRCode;

  const BASE_URL_KEY = 'pumpqr_base_url';
  const DEFAULT_LIVE_URL = 'https://hiulungchu-art.github.io/pump-room-qr/';

  const posterQr = document.getElementById('posterQr');
  const posterUrl = document.getElementById('posterUrl');
  const btnOpenSite = document.getElementById('btnOpenSite');
  const baseUrlInput = document.getElementById('baseUrlInput');
  const fileWarn = document.getElementById('fileProtoWarn');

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

  function targetUrl() {
    return normalizeBase(baseUrlInput.value);
  }

  function buildSvg(url, border) {
    try {
      return QR.toSVG(url, { ecc: 'H', border });
    } catch (e) {
      return QR.toSVG(url, { ecc: 'M', border });
    }
  }

  function render() {
    const url = targetUrl();
    try {
      posterQr.innerHTML = buildSvg(url, 2);
    } catch (err) {
      posterQr.innerHTML = '<div style="font-size:13px;color:var(--bad);">網址過長，無法產生 QR Code</div>';
    }
    posterUrl.textContent = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
    btnOpenSite.href = url;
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
    S.toast('已重設為預設網站網址');
  });

  document.getElementById('btnPrintPoster').addEventListener('click', () => {
    window.print();
  });

  document.getElementById('btnDlSvg').addEventListener('click', () => {
    const svg = buildSvg(targetUrl(), 4);
    S.download(svg, 'pump-room-qr.svg', 'image/svg+xml;charset=utf-8');
    S.toast('已下載 pump-room-qr.svg');
  });

  document.getElementById('btnCopyUrl').addEventListener('click', async () => {
    const url = targetUrl();
    try {
      await navigator.clipboard.writeText(url);
      S.toast('已複製網址');
    } catch (e) {
      window.prompt('複製網址', url);
    }
  });

  initBaseUrl();
  render();
})();
