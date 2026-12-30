/**
 * 瀏覽器端真正 3 頁 A4 橫向 PDF 產生器（html2canvas + jsPDF）
 * 動態載入 CDN（cdnjs 優先，jsdelivr 備援），簽名轉 PNG 避免 SVG 污染畫布
 */
window.PdfExport = (() => {
  const S = window.Store;
  const Sign = window.Sign;
  const RR = window.ReportRender;

  const LIB_URLS = {
    html2canvas: [
      'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
      'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'
    ],
    jspdf: [
      'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
      'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'
    ]
  };

  let libsPromise = null;

  function injectScript(url) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.onload = () => resolve();
      s.onerror = () => {
        s.remove();
        reject(new Error(`載入失敗：${url}`));
      };
      document.head.appendChild(s);
    });
  }

  async function loadWithFallback(checkFn, urls, label) {
    if (checkFn()) return;
    let lastErr = null;
    for (const url of urls) {
      try {
        await injectScript(url);
        if (checkFn()) return;
      } catch (e) {
        lastErr = e;
      }
    }
    throw new Error(`無法載入 ${label} 函式庫，請檢查網路連線後再試。${lastErr ? ' (' + lastErr.message + ')' : ''}`);
  }

  function loadLibs() {
    if (window.html2canvas && window.jspdf && window.jspdf.jsPDF) {
      return Promise.resolve();
    }
    if (!libsPromise) {
      libsPromise = Promise.all([
        loadWithFallback(() => typeof window.html2canvas === 'function', LIB_URLS.html2canvas, 'html2canvas'),
        loadWithFallback(() => Boolean(window.jspdf && window.jspdf.jsPDF), LIB_URLS.jspdf, 'jsPDF')
      ]).catch(err => {
        libsPromise = null;
        throw err;
      });
    }
    return libsPromise;
  }

  function makeFilename(project, isApproved) {
    const datePart = S.fmtDateShort(project.createdDate || S.todayISO()) || S.todayISO();
    const rawName = String(project.name || '消防泵房巡查')
      .replace(/[\\/:*?"<>|\r\n]+/g, '_')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
    const statusTag = isApproved ? '已批核' : '預覽';
    let out = `${datePart}_${rawName}_${statusTag}.pdf`;
    if (out.length > 160) {
      out = out.slice(0, 152).replace(/_+$/, '') + '.pdf';
    }
    return out;
  }

  function waitForImages(rootEl) {
    const imgs = Array.from(rootEl.querySelectorAll('img'));
    if (!imgs.length) return Promise.resolve();
    return Promise.all(imgs.map(img => new Promise(resolve => {
      if (img.complete) {
        resolve();
        return;
      }
      const done = () => resolve();
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
      setTimeout(done, 4000);
    })));
  }

  function waitForFonts() {
    if (document.fonts && document.fonts.ready) {
      return Promise.race([
        document.fonts.ready.catch(() => {}),
        new Promise(r => setTimeout(r, 1500))
      ]);
    }
    return Promise.resolve();
  }

  function arrayBufferToBase64(buf) {
    const bytes = new Uint8Array(buf);
    const chunkSize = 0x8000;
    let bin = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const sub = bytes.subarray(i, i + chunkSize);
      bin += String.fromCharCode.apply(null, sub);
    }
    return btoa(bin);
  }

  /**
   * 產生真實 3 頁 A4 橫向 PDF
   * @returns {Promise<{ blob: Blob, base64: string, filename: string, sizeBytes: number, pages: number }>}
   */
  async function generatePdf(project, opts = {}) {
    const isAdminView = Boolean(opts.isAdminView);
    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};
    const statusVal = isAdminView ? (project.adminStatus || project.status) : project.status;
    const isApproved = statusVal === 'approved';

    onProgress(0, 3, '載入 PDF 轉檔元件...');
    await loadLibs();

    const repSignUrl = Sign.toPngDataURL(project.submission?.sign, 120);
    const recvSignUrl = (isAdminView && isApproved && opts.adminReviewerSign)
      ? Sign.toPngDataURL(opts.adminReviewerSign, 120)
      : '';

    const container = document.createElement('div');
    container.setAttribute('aria-hidden', 'true');
    container.style.cssText = 'position:fixed;left:-20000px;top:0;width:287mm;background:#ffffff;z-index:-1;pointer-events:none;';
    container.innerHTML = RR.buildAllSheetsHTML(project, {
      isAdminView,
      adminReviewerSign: opts.adminReviewerSign || null,
      interactiveLinks: false,
      signFormat: 'png',
      repSignUrl,
      recvSignUrl
    });
    document.body.appendChild(container);

    try {
      await waitForFonts();
      await waitForImages(container);
      // 等待一幀完成版面計算
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

      const sheets = Array.from(container.querySelectorAll('.pdf-sheet'));
      if (!sheets.length) throw new Error('找不到報表頁面內容');

      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4',
        compress: true
      });

      for (let i = 0; i < sheets.length; i++) {
        onProgress(i + 1, sheets.length, `產生第 ${i + 1} / ${sheets.length} 頁影像...`);
        const canvas = await window.html2canvas(sheets[i], {
          scale: 2,
          backgroundColor: '#ffffff',
          useCORS: true,
          logging: false,
          windowWidth: 1200
        });
        const imgData = canvas.toDataURL('image/jpeg', 0.92);
        if (i > 0) pdf.addPage('a4', 'landscape');
        pdf.addImage(imgData, 'JPEG', 5, 5, 287, 199);
        canvas.width = 0;
        canvas.height = 0;
      }

      const buf = pdf.output('arraybuffer');
      const blob = new Blob([buf], { type: 'application/pdf' });
      const base64 = arrayBufferToBase64(buf);
      const filename = makeFilename(project, isApproved);

      return {
        blob,
        base64,
        filename,
        sizeBytes: blob.size,
        pages: sheets.length
      };
    } finally {
      container.remove();
    }
  }

  function downloadPdf(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'pump-room-report.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  return {
    loadLibs,
    generatePdf,
    downloadPdf,
    makeFilename
  };
})();
