/**
 * 輕量電子簽名板（向量筆畫 JSON 格式，適合放進壓縮連結及高清向量 PDF 列印）
 * 統一格式：
 * - 筆畫：{ type: 'strokes', w: 600, h: 200, strokes: [[x0,y0,x1,y1,...], ...] }
 * - 圖片（限管理員上傳）：{ type: 'image', dataUrl: 'data:image/png;base64,...' }
 */
window.Sign = (() => {
  const LOGICAL_W = 600;
  const LOGICAL_H = 200;
  const MAX_POINTS = 3000;

  function totalPoints(strokes) {
    let n = 0;
    for (let i = 0; i < strokes.length; i++) n += Math.floor(strokes[i].length / 2);
    return n;
  }

  function mount(container, opts = {}) {
    container.innerHTML = '';
    container.classList.add('sign-box');

    const canvas = document.createElement('canvas');
    canvas.className = 'sign-canvas';
    const hint = document.createElement('span');
    hint.className = 'sign-placeholder';
    hint.textContent = opts.placeholder || '在此處手寫簽名';

    container.appendChild(canvas);
    container.appendChild(hint);

    const ctx = canvas.getContext('2d');
    let dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    canvas.width = LOGICAL_W * dpr;
    canvas.height = LOGICAL_H * dpr;
    canvas.style.width = '100%';
    canvas.style.height = '100%';

    let value = null; // {type:'strokes',...} or {type:'image',...} or null
    let drawing = false;
    let currentStroke = null;
    let lastX = 0;
    let lastY = 0;

    function notify() {
      hint.classList.toggle('hidden', !isEmpty());
      if (typeof opts.onChange === 'function') opts.onChange(getValue());
    }

    function redraw() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
      if (!value) {
        hint.classList.remove('hidden');
        return;
      }
      hint.classList.add('hidden');
      if (value.type === 'strokes') {
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        (value.strokes || []).forEach(st => {
          if (st.length < 2) return;
          ctx.beginPath();
          ctx.moveTo(st[0], st[1]);
          if (st.length === 2) {
            ctx.lineTo(st[0] + 0.2, st[1] + 0.2);
          } else {
            for (let i = 2; i < st.length; i += 2) {
              ctx.lineTo(st[i], st[i + 1]);
            }
          }
          ctx.stroke();
        });
      } else if (value.type === 'image' && value.dataUrl) {
        const img = new Image();
        img.onload = () => {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
          const sc = Math.min((LOGICAL_W - 20) / img.width, (LOGICAL_H - 16) / img.height);
          const w = img.width * sc;
          const h = img.height * sc;
          ctx.drawImage(img, (LOGICAL_W - w) / 2, (LOGICAL_H - h) / 2, w, h);
        };
        img.src = value.dataUrl;
      }
    }

    function toLogical(e) {
      const r = canvas.getBoundingClientRect();
      const x = Math.round(((e.clientX - r.left) / r.width) * LOGICAL_W);
      const y = Math.round(((e.clientY - r.top) / r.height) * LOGICAL_H);
      return {
        x: Math.max(0, Math.min(LOGICAL_W, x)),
        y: Math.max(0, Math.min(LOGICAL_H, y))
      };
    }

    canvas.addEventListener('pointerdown', e => {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      if (!value || value.type !== 'strokes') {
        value = { type: 'strokes', w: LOGICAL_W, h: LOGICAL_H, strokes: [] };
        redraw();
      }
      if (totalPoints(value.strokes) >= MAX_POINTS) return;
      const p = toLogical(e);
      drawing = true;
      currentStroke = [p.x, p.y];
      lastX = p.x;
      lastY = p.y;
      value.strokes.push(currentStroke);
      redraw();
    });

    canvas.addEventListener('pointermove', e => {
      if (!drawing || !currentStroke) return;
      e.preventDefault();
      if (totalPoints(value.strokes) >= MAX_POINTS) return;
      const p = toLogical(e);
      const dx = p.x - lastX;
      const dy = p.y - lastY;
      if (dx * dx + dy * dy < 4) return; // 距離 < 2 不記
      currentStroke.push(p.x, p.y);
      lastX = p.x;
      lastY = p.y;
      redraw();
    });

    function finishStroke() {
      if (!drawing) return;
      drawing = false;
      currentStroke = null;
      notify();
    }

    canvas.addEventListener('pointerup', finishStroke);
    canvas.addEventListener('pointercancel', finishStroke);

    function getValue() {
      if (!value) return null;
      if (value.type === 'strokes') {
        if (!value.strokes || value.strokes.length === 0) return null;
        return JSON.parse(JSON.stringify(value));
      }
      if (value.type === 'image' && value.dataUrl) {
        return { type: 'image', dataUrl: value.dataUrl };
      }
      return null;
    }

    function setValue(sig) {
      value = sig ? JSON.parse(JSON.stringify(sig)) : null;
      redraw();
      notify();
    }

    function clear() {
      value = null;
      drawing = false;
      currentStroke = null;
      redraw();
      notify();
    }

    function isEmpty() {
      return getValue() === null;
    }

    return { getValue, setValue, clear, isEmpty };
  }

  function getStrokeBounds(sig) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const valid = [];
    (sig.strokes || []).forEach(st => {
      if (!Array.isArray(st) || st.length < 2) return;
      valid.push(st);
      for (let i = 0; i < st.length; i += 2) {
        const x = st[i], y = st[i + 1];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    });
    if (!valid.length || !Number.isFinite(minX)) return null;
    const pad = 10;
    const x = Math.max(0, Math.floor(minX - pad));
    const y = Math.max(0, Math.floor(minY - pad));
    const w = Math.max(20, Math.ceil(maxX - minX + pad * 2));
    const h = Math.max(20, Math.ceil(maxY - minY + pad * 2));
    return { valid, x, y, w, h };
  }

  function toSVG(sig) {
    if (!sig || sig.type !== 'strokes' || !Array.isArray(sig.strokes) || sig.strokes.length === 0) {
      return '';
    }
    const b = getStrokeBounds(sig);
    if (!b) return '';
    const paths = b.valid.map(st => {
      let d = `M${st[0]},${st[1]}`;
      if (st.length === 2) {
        d += `L${st[0] + 0.2},${st[1] + 0.2}`;
      } else {
        for (let i = 2; i < st.length; i += 2) {
          d += `L${st[i]},${st[i + 1]}`;
        }
      }
      return d;
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x} ${b.y} ${b.w} ${b.h}" width="${b.w}" height="${b.h}">` +
      `<path d="${paths.join('')}" fill="none" stroke="#111111" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  /**
   * 轉為透明背景 PNG dataURL（供 html2canvas 產生 PDF 使用，避免 SVG dataURL 污染畫布或漏繪）
   */
  function toPngDataURL(sig, targetH = 120) {
    if (!sig) return '';
    if (sig.type === 'image') return sig.dataUrl || '';
    if (sig.type !== 'strokes' || !Array.isArray(sig.strokes) || sig.strokes.length === 0) {
      return '';
    }
    const b = getStrokeBounds(sig);
    if (!b) return '';
    const maxW = 420;
    const scale = Math.min(targetH / b.h, maxW / b.w);
    const cw = Math.max(24, Math.round(b.w * scale));
    const ch = Math.max(24, Math.round(b.h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.translate(-b.x, -b.y);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    b.valid.forEach(st => {
      ctx.beginPath();
      ctx.moveTo(st[0], st[1]);
      if (st.length === 2) {
        ctx.lineTo(st[0] + 0.2, st[1] + 0.2);
      } else {
        for (let i = 2; i < st.length; i += 2) {
          ctx.lineTo(st[i], st[i + 1]);
        }
      }
      ctx.stroke();
    });

    return canvas.toDataURL('image/png');
  }

  function toDataURL(sig) {
    if (!sig) return '';
    if (sig.type === 'image') return sig.dataUrl || '';
    if (sig.type === 'strokes') {
      const svg = toSVG(sig);
      if (!svg) return '';
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
    return '';
  }

  function fromFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('沒有選擇檔案'));
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('讀取圖片失敗'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('無效的圖片檔案'));
        img.onload = () => {
          const maxW = 600;
          const sc = img.width > maxW ? maxW / img.width : 1;
          const w = Math.max(1, Math.round(img.width * sc));
          const h = Math.max(1, Math.round(img.height * sc));
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve({ type: 'image', dataUrl: c.toDataURL('image/png') });
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  return { mount, toSVG, toDataURL, toPngDataURL, fromFile };
})();
