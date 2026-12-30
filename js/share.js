/**
 * 連結壓縮編碼與分享模組（無後端傳送專案資料 / 審批結果）
 * 格式：z1.<deflate-raw base64url>（瀏覽器支援 CompressionStream 時）或 j1.<base64url>
 */
window.Share = (() => {
  const DEFAULT_BASE = 'https://hiulungchu-art.github.io/pump-room-qr/';
  const BASE_KEY = 'pumpqr_base_url';

  function baseUrl() {
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      return location.href.replace(/[^/]*(\?.*)?(#.*)?$/, '');
    }
    const saved = localStorage.getItem(BASE_KEY);
    if (saved) return saved.endsWith('/') ? saved : saved + '/';
    return DEFAULT_BASE;
  }

  function bytesToBase64Url(bytes) {
    const CHUNK = 0x8000;
    let bin = '';
    for (let i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToBytes(b64url) {
    const padLen = (4 - (b64url.length % 4)) % 4;
    const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function compressBytes(bytes) {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const buf = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(buf);
  }

  async function decompressBytes(bytes) {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const buf = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(buf);
  }

  async function encode(obj) {
    const jsonBytes = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream !== 'undefined') {
      try {
        const compressed = await compressBytes(jsonBytes);
        return 'z1.' + bytesToBase64Url(compressed);
      } catch (e) { /* fallback to j1 */ }
    }
    return 'j1.' + bytesToBase64Url(jsonBytes);
  }

  async function decode(rawInput) {
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) throw new Error('內容空白');

    // 若貼入的是完整 JSON
    if (trimmed.startsWith('{')) {
      return JSON.parse(trimmed);
    }

    const token = extractToken(trimmed);
    if (!token) throw new Error('找不到有效的連結或代碼');

    if (token.startsWith('z1.')) {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('此瀏覽器不支援解壓縮，請改用 JSON 檔案匯入');
      }
      const bytes = base64UrlToBytes(token.slice(3));
      const out = await decompressBytes(bytes);
      return JSON.parse(new TextDecoder().decode(out));
    }

    if (token.startsWith('j1.')) {
      const bytes = base64UrlToBytes(token.slice(3));
      return JSON.parse(new TextDecoder().decode(bytes));
    }

    throw new Error('不支援的連結格式');
  }

  function extractToken(text) {
    const s = String(text || '').trim();
    if (!s) return null;
    if (s.startsWith('{')) return s;
    const hashIdx = s.indexOf('#p=');
    if (hashIdx >= 0) {
      return decodeURIComponent(s.slice(hashIdx + 3).split('&')[0].trim());
    }
    const plainIdx = s.indexOf('p=');
    if (plainIdx >= 0 && /(z1\.|j1\.)/.test(s)) {
      return decodeURIComponent(s.slice(plainIdx + 2).split('&')[0].trim());
    }
    const m = s.match(/(z1\.[A-Za-z0-9\-_]+|j1\.[A-Za-z0-9\-_]+)/);
    return m ? m[1] : null;
  }

  async function buildLink(page, payload) {
    const token = await encode(payload);
    return `${baseUrl()}${page}#p=${token}`;
  }

  async function shareOrCopy(url, title) {
    if (navigator.share) {
      try {
        await navigator.share({ title: title || '消防泵房巡查', url });
        return 'shared';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'cancelled';
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(url);
        return 'copied';
      } catch (e) { /* fallback to prompt */ }
    }
    window.prompt('請複製以下連結：', url);
    return 'prompted';
  }

  async function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (e) { /* fallback */ }
    }
    window.prompt('請複製以下連結：', text);
    return false;
  }

  return {
    DEFAULT_BASE, baseUrl, encode, decode, extractToken, buildLink, shareOrCopy, copyText
  };
})();
