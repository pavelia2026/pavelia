/* PAVELIA — Cámara inteligente para fotos de registro.
 * - Cámara en vivo con guía de encuadre y medidor de luz, nitidez y reflejos.
 * - Al disparar toma una ráfaga corta y se queda con la foto más nítida (evita fotos movidas).
 * - Revisa la foto y avisa si salió oscura, borrosa, quemada o con reflejos; permite repetirla.
 * - Mejora automática: corrige luz y contraste y da un poco de nitidez, sin cambiar el color del metal.
 * Uso: const file = await PavCamera.open({ title: 'Foto del lote' });  // File JPEG o null
 */
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MAX_OUT = 2000;

  /* ---------- Análisis de calidad ---------- */
  function analyze(src, w = 320) {
    const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height;
    const h = Math.max(1, Math.round(w * sh / sw));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(src, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    const n = w * h, Y = new Float32Array(n), hist = new Uint32Array(256);
    let sum = 0, sum2 = 0, glare = 0, dark = 0, center = 0;
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const y = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
      Y[i] = y; sum += y; sum2 += y * y; hist[y | 0]++;
      const cx = i % w, cy = (i / w) | 0;
      const inCenter = cx > w * 0.25 && cx < w * 0.75 && cy > h * 0.25 && cy < h * 0.75;
      if (inCenter) { center++; if (y >= 250) glare++; }
      if (y < 25) dark++;
    }
    const pct = t => { let acc = 0; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * t) return i; } return 255; };
    const range = Math.max(20, pct(0.995) - pct(0.005));
    const mean = sum / n, std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
    // Nitidez: promedio del 3 % de bordes más fuertes (no la penaliza un fondo liso)
    const lap = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      lap.push(Math.abs(4 * Y[i] - Y[i - 1] - Y[i + 1] - Y[i - w] - Y[i + w]));
    }
    lap.sort((a, b) => b - a);
    const top = lap.slice(0, Math.max(1, Math.floor(lap.length * 0.03)));
    // Relativa al contraste de la foto: una foto oscura pero enfocada no cuenta como borrosa
    const sharp = top.reduce((s, v) => s + v, 0) / top.length / range * 100;
    return { mean, std, sharp, range, glare: center ? glare / center : 0, dark: dark / n, width: sw, height: sh };
  }
  function verdict(q) {
    const issues = [];
    if (q.mean < 65) issues.push(['luz', 'Muy oscura: busca más luz o enciende la linterna']);
    else if (q.mean > 242) issues.push(['luz', 'Demasiada luz: la foto sale quemada']);
    if (q.sharp < 20) issues.push(['nitidez', 'Borrosa o movida: apoya el teléfono y acércate solo hasta que enfoque']);
    if (q.glare > 0.12 && q.mean < 200) issues.push(['reflejo', 'Reflejos fuertes: inclina un poco la pieza o aleja la luz directa']);
    if (q.range < 35 && q.mean >= 65) issues.push(['contraste', 'Poco contraste: usa un fondo liso que contraste con la pieza']);
    if (Math.min(q.width, q.height) < 700) issues.push(['resolución', 'Resolución baja: la foto puede verse pixelada']);
    return issues;
  }
  const scoreText = q => ({
    luz: q.mean < 65 || q.mean > 242 ? 'bad' : q.mean < 90 ? 'mid' : 'ok',
    nitidez: q.sharp < 20 ? 'bad' : q.sharp < 30 ? 'mid' : 'ok',
    reflejo: q.glare > 0.12 && q.mean < 200 ? 'bad' : q.glare > 0.06 && q.mean < 200 ? 'mid' : 'ok',
  });

  /* ---------- Mejora automática ---------- */
  function enhance(canvas, q) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const { width: w, height: h } = canvas;
    const img = ctx.getImageData(0, 0, w, h), d = img.data;
    // Niveles automáticos sobre la luminosidad (mismo factor para R, G y B: el dorado sigue dorado)
    const hist = new Uint32Array(256);
    for (let p = 0; p < d.length; p += 16) hist[(0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]) | 0]++;
    const total = hist.reduce((s, v) => s + v, 0);
    const pct = t => { let acc = 0; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= total * t) return i; } return 255; };
    let lo = Math.min(pct(0.005), 40), hi = Math.max(pct(0.995), 200);
    if (hi - lo < 120) { lo = Math.max(0, lo - 10); hi = Math.min(255, hi + 10); }
    const scale = Math.min(1.6, 255 / Math.max(1, hi - lo));
    // Si está oscura, aclara los tonos medios (gamma)
    const mid = Math.min(255, Math.max(1, (q.mean - lo) * scale));
    const gamma = Math.min(1.35, Math.max(0.7, Math.log(0.52) / Math.log(mid / 255)));
    const lut = new Uint8ClampedArray(256);
    for (let i = 0; i < 256; i++) lut[i] = 255 * Math.pow(Math.min(1, Math.max(0, (i - lo) * scale / 255)), 1 / gamma);
    for (let p = 0; p < d.length; p += 4) { d[p] = lut[d[p]]; d[p + 1] = lut[d[p + 1]]; d[p + 2] = lut[d[p + 2]]; }
    // Nitidez suave (máscara de enfoque 3×3)
    const amt = q.sharp < 30 ? 0.45 : 0.25;
    const src = new Uint8ClampedArray(d);
    const row = w * 4;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const p = y * row + x * 4;
      for (let k = 0; k < 3; k++) {
        const c = src[p + k];
        const blur = (src[p + k - 4] + src[p + k + 4] + src[p + k - row] + src[p + k + row]) / 4;
        d[p + k] = c + amt * (c - blur);
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  const toCanvas = (src, max = MAX_OUT) => {
    const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height;
    const s = Math.min(1, max / Math.max(sw, sh));
    const c = document.createElement('canvas'); c.width = Math.round(sw * s); c.height = Math.round(sh * s);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(src, 0, 0, c.width, c.height);
    return c;
  };
  const canvasToFile = c => new Promise(r => c.toBlob(b => r(new File([b], `foto-${Date.now()}.jpg`, { type: 'image/jpeg' })), 'image/jpeg', 0.9));
  const loadImage = file => new Promise((res, rej) => {
    const url = URL.createObjectURL(file); const im = new Image();
    im.onload = () => { res(im); setTimeout(() => URL.revokeObjectURL(url), 1000); }; im.onerror = rej; im.src = url;
  });

  /* ---------- Interfaz ---------- */
  function open({ title = 'Tomar foto', hint = 'Centra la pieza dentro del recuadro, sobre un fondo liso.' } = {}) {
    return new Promise(resolve => {
      const el = document.createElement('div');
      el.className = 'cam';
      el.innerHTML = `
        <div class="cam-top"><button type="button" class="cam-x" data-x aria-label="Cerrar">×</button><b>${esc(title)}</b><span></span></div>
        <div class="cam-stage">
          <video playsinline muted autoplay></video>
          <div class="cam-guide"><i></i><i></i><i></i><i></i></div>
          <p class="cam-msg">Abriendo la cámara…</p>
        </div>
        <div class="cam-meter"><span data-m="luz">Luz</span><span data-m="nitidez">Nitidez</span><span data-m="reflejo">Reflejos</span></div>
        <p class="cam-hint">${esc(hint)}</p>
        <div class="cam-bar">
          <label class="cam-side"><input type="file" accept="image/*" hidden><span>▣</span><small>Galería</small></label>
          <button type="button" class="cam-shot" aria-label="Tomar foto"><span></span></button>
          <button type="button" class="cam-side" data-torch hidden><span>ϟ</span><small>Linterna</small></button>
          <button type="button" class="cam-side" data-flip><span>⟲</span><small>Girar</small></button>
        </div>
        <div class="cam-review" hidden>
          <div class="cam-review-img"><img alt=""></div>
          <ul class="cam-report"></ul>
          <label class="cam-enh"><input type="checkbox" checked> Mejora automática de luz y nitidez</label>
          <div class="cam-review-bar"><button type="button" class="btn btn-ghost" data-retry>Repetir</button><button type="button" class="btn btn-gold" data-use>Usar esta foto</button></div>
        </div>`;
      document.body.appendChild(el);
      document.body.style.overflow = 'hidden';
      const $ = s => el.querySelector(s);
      const video = $('video');
      let stream = null, facing = 'environment', timer = null, torchOn = false, done = false;
      let shot = null; // { raw: canvas, q, enhanced: canvas }

      const finish = file => {
        if (done) return; done = true;
        clearInterval(timer);
        if (stream) stream.getTracks().forEach(t => t.stop());
        el.remove(); document.body.style.overflow = '';
        resolve(file || null);
      };
      $('[data-x]').onclick = () => finish(null);

      async function start() {
        if (stream) stream.getTracks().forEach(t => t.stop());
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          $('.cam-msg').textContent = 'Este navegador no permite usar la cámara aquí. Toca "Galería" para elegir o tomar una foto.';
          return;
        }
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1920 } } });
          video.srcObject = stream; await video.play().catch(() => {});
          $('.cam-msg').textContent = '';
          const track = stream.getVideoTracks()[0];
          const caps = track.getCapabilities ? track.getCapabilities() : {};
          $('[data-torch]').hidden = !caps.torch;
          clearInterval(timer);
          timer = setInterval(live, 450);
        } catch (err) {
          $('.cam-msg').textContent = 'No se pudo abrir la cámara (permiso denegado o en uso). Toca "Galería" para elegir o tomar una foto.';
        }
      }
      function live() {
        if (!video.videoWidth || !$('.cam-review').hidden) return;
        const q = analyze(video, 200);
        const s = scoreText(q);
        el.querySelectorAll('[data-m]').forEach(m => (m.className = s[m.dataset.m]));
        const issues = verdict({ ...q, width: video.videoWidth, height: video.videoHeight }).filter(i => i[0] !== 'resolución');
        $('.cam-hint').textContent = issues.length ? issues[0][1] : '✓ Todo bien: toca el botón para tomar la foto';
        $('.cam-hint').classList.toggle('good', !issues.length);
        $('.cam-shot').classList.toggle('ready', !issues.length);
      }
      $('[data-flip]').onclick = () => { facing = facing === 'environment' ? 'user' : 'environment'; start(); };
      $('[data-torch]').onclick = async () => {
        try { torchOn = !torchOn; await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: torchOn }] }); $('[data-torch]').classList.toggle('on', torchOn); } catch {}
      };

      // Ráfaga: toma 4 cuadros y guarda el más nítido
      $('.cam-shot').onclick = async () => {
        if (!video.videoWidth) return $('.cam-side input').click();
        $('.cam-shot').disabled = true; el.classList.add('flash');
        let best = null;
        for (let i = 0; i < 4; i++) {
          const c = toCanvas(video);
          const q = analyze(c);
          if (!best || q.sharp > best.q.sharp) best = { raw: c, q: { ...q, width: video.videoWidth, height: video.videoHeight } };
          await new Promise(r => setTimeout(r, 110));
        }
        el.classList.remove('flash'); $('.cam-shot').disabled = false;
        review(best);
      };
      $('.cam-side input').onchange = async e => {
        const f = e.target.files[0]; e.target.value = '';
        if (!f) return;
        try {
          const im = await loadImage(f);
          const c = toCanvas(im);
          review({ raw: c, q: { ...analyze(c), width: im.naturalWidth, height: im.naturalHeight } });
        } catch { alert('No se pudo leer esa imagen. Prueba con otra (JPG o PNG).'); }
      };

      function review(s) {
        shot = s;
        const copy = document.createElement('canvas'); copy.width = s.raw.width; copy.height = s.raw.height;
        copy.getContext('2d').drawImage(s.raw, 0, 0);
        shot.enhanced = enhance(copy, s.q);
        const issues = verdict(s.q);
        $('.cam-report').innerHTML = issues.length
          ? issues.map(([, t]) => `<li class="warn">⚠ ${esc(t)}</li>`).join('') + '<li class="tip">Te recomendamos repetirla. Si igual quieres usarla, la mejora automática ayudará.</li>'
          : '<li class="ok">✓ Buena luz, nítida y sin reflejos fuertes</li>';
        $('.cam-enh input').checked = true;
        showPreview();
        $('.cam-review').hidden = false;
        $('[data-use]').textContent = issues.length ? 'Usar de todos modos' : 'Usar esta foto';
      }
      const showPreview = () => { $('.cam-review-img img').src = ($('.cam-enh input').checked ? shot.enhanced : shot.raw).toDataURL('image/jpeg', 0.8); };
      $('.cam-enh input').onchange = showPreview;
      $('[data-retry]').onclick = () => { $('.cam-review').hidden = true; shot = null; if (!stream) $('.cam-side input').click(); };
      $('[data-use]').onclick = async () => finish(await canvasToFile($('.cam-enh input').checked ? shot.enhanced : shot.raw));

      start();
    });
  }

  // Revisa una foto ya elegida (sin cámara en vivo) y devuelve los problemas encontrados
  async function check(file) {
    try { const im = await loadImage(file); const c = toCanvas(im, 800); return verdict({ ...analyze(c), width: im.naturalWidth, height: im.naturalHeight }); }
    catch { return []; }
  }

  window.PavCamera = { open, check, analyze, verdict, enhance };
})();
