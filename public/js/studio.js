/* PAVELIA — Estudio de joyas a medida */
(() => {
  const $ = s => document.querySelector(s);
  const P = () => window.PAVELIA || {};
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = msg => (P().toast ? P().toast(msg) : alert(msg));
  const KEY = 'pavelia_design';

  const PENDANT = `<svg viewBox="0 0 200 200"><ellipse cx="100" cy="176" rx="34" ry="5" fill="url(#gShadow)"/>
    <circle cx="100" cy="40" r="9" fill="none" stroke="url(#gGold)" stroke-width="4"/>
    <path d="M100 52c26 30 38 52 38 72a38 38 0 0 1-76 0c0-20 12-42 38-72z" fill="url(#gGem)" stroke="url(#gGold)" stroke-width="4"/>
    <path d="M84 118c0-10 5-20 12-28" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/></svg>`;
  const GEM = `<svg viewBox="0 0 200 200"><ellipse cx="100" cy="170" rx="50" ry="6" fill="url(#gShadow)"/>
    <path d="M60 60h80l24 28-64 70-64-70z" fill="url(#gGem)" stroke="url(#gGold)" stroke-width="3"/>
    <path d="M36 88h128M60 60l20 28 20-28 20 28 20-28M80 88l20 70 20-70" fill="none" stroke="#aab4bb" stroke-width="1"/></svg>`;
  const PIECES = [
    { id: 'anillo', label: 'Anillo', art: () => P().ART.ring, hint: 'Con nombre, iniciales o logo' },
    { id: 'pulsera', label: 'Pulsera', art: () => P().ART.bracelet, hint: 'Rígida, de eslabones o con dijes' },
    { id: 'cadena', label: 'Cadena', art: () => P().ART.necklace, hint: 'Con o sin colgante' },
    { id: 'dije', label: 'Dije', art: () => PENDANT, hint: 'Medalla, inicial, símbolo' },
    { id: 'aretes', label: 'Aretes', art: () => P().ART.earrings, hint: 'Broquel, argolla o colgante' },
    { id: 'otro', label: 'Otra idea', art: () => GEM, hint: 'Cuéntanos qué imaginas' },
  ];
  const pieceLabel = id => (PIECES.find(p => p.id === id) || {}).label || id;

  // Estado: { pieceType, messages: [{role, text, image?, suggestions?, proposal?}] }
  let state = load();
  let pendingImage = null; // { data, mediaType, preview }
  let busy = false;

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
  }
  function save() {
    if (!state) return localStorage.removeItem(KEY);
    // Las imágenes no se guardan en el navegador para no llenar la memoria
    const light = { ...state, messages: state.messages.map(m => (m.image ? { ...m, image: { mediaType: m.image.mediaType, preview: '' } } : m)) };
    try { localStorage.setItem(KEY, JSON.stringify(light)); } catch { /* sin espacio: seguimos sin guardar */ }
  }
  const latestProposal = () => state && [...state.messages].reverse().map(m => m.proposal).find(Boolean);

  /* ---------- Abrir / cerrar ---------- */
  function open() {
    $('#studio').hidden = false;
    document.body.style.overflow = 'hidden';
    render();
  }
  function close() {
    $('#studio').hidden = true;
    document.body.style.overflow = '';
  }
  const enabled = () => !!(P().custom && P().custom.enabled);
  document.addEventListener('click', e => {
    if (e.target.closest('[data-open-studio]')) { e.preventDefault(); if (enabled()) open(); }
  });
  $('#studioClose').addEventListener('click', close);
  $('#studioRestart').addEventListener('click', () => {
    if (!confirm('¿Empezar un diseño nuevo? Se borrará esta conversación.')) return;
    state = null; save(); render();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('#studio').hidden) {
      if (!$('#requestModal').hidden) $('#requestModal').hidden = true; else close();
    }
  });
  if (location.hash === '#disenar') {
    const wait = setInterval(() => { if (window.PAVELIA) { clearInterval(wait); if (enabled()) open(); } }, 200);
    setTimeout(() => clearInterval(wait), 8000);
  }

  /* ---------- Paso 1 ---------- */
  function renderPick() {
    $('#pickGrid').innerHTML = PIECES.map(p => `
      <button class="pick" data-piece="${p.id}">
        <span class="pick-art">${p.art()}</span>
        <b>${p.label}</b><small>${p.hint}</small>
      </button>`).join('');
  }
  $('#pickGrid').addEventListener('click', e => {
    const b = e.target.closest('[data-piece]'); if (!b) return;
    const id = b.dataset.piece;
    state = { pieceType: id, messages: [] };
    const what = { anillo: 'un anillo único', pulsera: 'una pulsera única', cadena: 'una cadena única', dije: 'un dije único', aretes: 'unos aretes únicos' }[id];
    const first = what ? `Hola, quiero crear ${what}.` : 'Hola, quiero crear una joya única y me gustaría que me ayudes a diseñarla.';
    send(first);
  });

  /* ---------- Render ---------- */
  function render() {
    const started = state && state.messages.length;
    $('#studioPick').hidden = !!started;
    $('#studioMain').hidden = !started;
    $('#studioRestart').hidden = !started;
    if (!started) return renderPick();
    renderLog(); renderPreview(); renderSuggestions();
  }

  const svgImg = svg => svg ? `<img class="sketch" alt="Boceto de la joya" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}">` : '';
  // Texto simple con **negritas** y saltos de línea
  const fmt = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');

  function specRows(p) {
    return [['Pieza', p.pieceType], ['Metal', p.metal], ['Medida', p.size], ['Piedras', p.stones], ['Grabado', p.engraving], ['Acabado', p.finish]]
      .filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
  }
  function proposalCard(p, isLatest) {
    return `<div class="proposal">
      <div class="proposal-media">${svgImg(p.svg) || `<div class="art">${P().ART.ring}</div>`}</div>
      <div class="proposal-body">
        <p class="kicker">Propuesta</p>
        <h4>${esc(p.title)}</h4>
        <p>${esc(p.summary)}</p>
        <dl class="specs">${specRows(p)}</dl>
        ${p.details && p.details.length ? `<ul class="proposal-details">${p.details.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
        ${isLatest ? `<div class="proposal-actions">
          <button class="btn btn-dark" data-request>Solicitar esta joya</button>
          <button class="btn btn-outline" data-change>Hacer cambios</button></div>` : ''}
      </div></div>`;
  }

  function renderLog() {
    const latest = latestProposal();
    $('#chatLog').innerHTML = state.messages.map((m, i) => {
      if (m.role === 'user') {
        return `<div class="msg user">${m.image && m.image.preview ? `<img class="msg-img" src="${m.image.preview}" alt="Imagen adjunta">` : m.image ? '<span class="msg-file">Imagen adjunta</span>' : ''}${m.text ? `<p>${fmt(m.text)}</p>` : ''}</div>`;
      }
      return `<div class="msg bot"><span class="avatar">P</span><div class="bubble"><p>${fmt(m.text)}</p>${m.proposal ? proposalCard(m.proposal, m.proposal === latest) : ''}</div></div>`;
    }).join('') + (busy ? `<div class="msg bot"><span class="avatar">P</span><div class="bubble typing"><span></span><span></span><span></span><em id="typingText">Pensando ideas para ti…</em></div></div>` : '');
    const log = $('#chatLog');
    requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  }

  function renderPreview() {
    const p = latestProposal();
    const piece = PIECES.find(x => x.id === state.pieceType) || PIECES[5];
    $('#studioPreview').innerHTML = p
      ? `<div class="preview-media">${svgImg(p.svg)}</div>
         <div class="preview-info"><p class="kicker">Tu diseño</p><h3>${esc(p.title)}</h3><dl class="specs">${specRows(p)}</dl>
         <button class="btn btn-dark btn-block" data-request>Solicitar esta joya</button></div>`
      : `<div class="preview-media"><div class="art">${piece.art()}</div></div>
         <div class="preview-info"><p class="kicker">${esc(piece.label)} a medida</p><h3>Tu boceto aparecerá aquí</h3>
         <p class="preview-help">Cuéntale a nuestra diseñadora tu idea. Puedes adjuntar el logo de tu empresa o una foto de inspiración con el clip.</p></div>`;
  }

  function renderSuggestions() {
    const last = state.messages[state.messages.length - 1];
    const list = !busy && last && last.role === 'assistant' ? (last.suggestions || []) : [];
    $('#chatSuggest').innerHTML = list.map(s => `<button type="button" class="chip-suggest">${esc(s)}</button>`).join('');
  }
  $('#chatSuggest').addEventListener('click', e => {
    const b = e.target.closest('.chip-suggest'); if (b) send(b.textContent);
  });

  /* ---------- Enviar mensajes ---------- */
  function historyForServer() {
    return state.messages.map(m => {
      if (m.role === 'user') return { role: 'user', text: m.text, image: m.image && m.image.data ? { data: m.image.data, mediaType: m.image.mediaType } : undefined };
      let text = m.text;
      if (m.proposal) {
        const p = m.proposal;
        text += `\n\n[Propuesta presentada al cliente: "${p.title}" — ${p.summary} Metal: ${p.metal}. Medida: ${p.size || '—'}. Piedras: ${p.stones || '—'}. Grabado: ${p.engraving || '—'}. Acabado: ${p.finish || '—'}.]`;
      }
      return { role: 'assistant', text };
    });
  }

  const TYPING = ['Pensando ideas para ti…', 'Eligiendo materiales…', 'Dibujando el boceto…', 'Puliendo los detalles…'];
  async function send(text) {
    text = String(text || '').trim();
    if (busy || (!text && !pendingImage)) return;
    state.messages.push({ role: 'user', text, image: pendingImage || undefined });
    pendingImage = null; renderFileTag();
    $('#chatText').value = ''; autosize();
    busy = true; render();
    let tick = 0;
    const timer = setInterval(() => { const el = $('#typingText'); if (el) el.textContent = TYPING[++tick % TYPING.length]; }, 5000);
    try {
      const res = await fetch('/api/design/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pieceType: state.pieceType, history: historyForServer() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo conectar con la diseñadora.');
      state.messages.push({ role: 'assistant', text: data.message, suggestions: data.suggestions, proposal: data.proposal || undefined });
    } catch (err) {
      // Devolvemos el mensaje al cuadro de texto para que pueda reintentar
      const lastMsg = state.messages.pop();
      $('#chatText').value = lastMsg.text; autosize();
      if (lastMsg.image) { pendingImage = lastMsg.image; renderFileTag(); }
      if (!state.messages.length) state = null;
      toast(err.message);
    } finally {
      clearInterval(timer);
      busy = false; save(); render();
    }
  }

  $('#chatForm').addEventListener('submit', e => { e.preventDefault(); send($('#chatText').value); });
  $('#chatText').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send($('#chatText').value); }
  });
  const autosize = () => { const t = $('#chatText'); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 140) + 'px'; };
  $('#chatText').addEventListener('input', autosize);

  /* ---------- Adjuntar imagen ---------- */
  async function shrink(file) {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.85);
    return { data: url.split(',')[1], mediaType: 'image/jpeg', preview: url };
  }
  $('#chatFile').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (state.messages.filter(m => m.image && m.image.data).length >= 2) return toast('Puedes adjuntar hasta 2 imágenes por diseño.');
    try { pendingImage = await shrink(f); renderFileTag(); $('#chatText').focus(); }
    catch { toast('No se pudo leer esa imagen. Prueba con JPG o PNG.'); }
  });
  function renderFileTag() {
    const tag = $('#chatFileTag');
    tag.hidden = !pendingImage;
    tag.innerHTML = pendingImage ? `<img src="${pendingImage.preview}" alt=""><span>Imagen lista para enviar</span><button type="button" aria-label="Quitar">×</button>` : '';
  }
  $('#chatFileTag').addEventListener('click', e => { if (e.target.closest('button')) { pendingImage = null; renderFileTag(); } });

  /* ---------- Propuesta: cambios y solicitud ---------- */
  document.addEventListener('click', e => {
    if ($('#studio').hidden) return;
    if (e.target.closest('[data-change]')) {
      $('#chatText').value = 'Me gustaría cambiar '; autosize(); $('#chatText').focus();
    }
    if (e.target.closest('[data-request]')) openRequest();
    if (e.target.closest('[data-close-request]')) $('#requestModal').hidden = true;
  });

  const REQUEST_FORM = $('#requestBody').innerHTML;
  function openRequest() {
    $('#requestBody').innerHTML = REQUEST_FORM;
    $('#requestModal').hidden = false;
    setTimeout(() => $('#requestForm [name=name]').focus(), 50);
  }

  $('#requestForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    const btn = f.querySelector('button.btn'); btn.disabled = true; btn.textContent = 'Enviando…';
    const proposal = latestProposal();
    const image = state.messages.map(m => m.image).find(i => i && i.data);
    try {
      const res = await fetch('/api/design/request', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: f.name.value, phone: f.phone.value, email: f.email.value, notes: f.notes.value,
          pieceType: pieceLabel(state.pieceType), proposal,
          transcript: state.messages.map(m => ({ role: m.role, text: m.text })),
          image: image ? { data: image.data, mediaType: image.mediaType } : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo enviar la solicitud.');
      const summary = proposal
        ? `Hola ${P().settings.storeName || 'PAVELIA'}, acabo de enviar mi solicitud de joya a medida:\n\n✦ ${proposal.title}\n${proposal.summary}\nMetal: ${proposal.metal}${proposal.size ? `\nMedida: ${proposal.size}` : ''}${proposal.stones ? `\nPiedras: ${proposal.stones}` : ''}${proposal.engraving ? `\nGrabado: ${proposal.engraving}` : ''}\n\nMi nombre: ${f.name.value}`
        : `Hola, acabo de enviar una solicitud de joya a medida (${pieceLabel(state.pieceType)}). Mi nombre: ${f.name.value}`;
      const wa = P().waLink ? P().waLink(summary) : '';
      $('#requestBody').innerHTML = `<div class="request-done">
        <p class="kicker">Solicitud enviada</p><h3>¡Gracias, ${esc(f.name.value.split(' ')[0])}!</h3>
        <p class="request-lead">Recibimos tu diseño. Nuestro equipo te escribirá pronto por WhatsApp con la cotización y los siguientes pasos.</p>
        ${wa ? `<a class="btn btn-dark btn-block" href="${esc(wa)}" target="_blank" rel="noopener">Escribirnos ahora por WhatsApp</a>` : ''}
        <button type="button" class="btn btn-outline btn-block" data-close-request>Seguir viendo mi diseño</button></div>`;
    } catch (err) {
      toast(err.message);
      btn.disabled = false; btn.textContent = 'Enviar solicitud';
    }
  });
})();
