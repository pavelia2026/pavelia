/* PAVELIA — panel de administración */
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let D = null;           // datos
  let view = 'dashboard';

  /* ---------- Utilidades ---------- */
  function toast(msg, err) {
    const t = $('#toast');
    t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false;
    clearTimeout(t._t); t._t = setTimeout(() => (t.hidden = true), err ? 4000 : 2200);
  }
  async function api(url, opts = {}) {
    const res = await fetch(url, {
      ...opts,
      headers: { ...(opts.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), 'X-Pavelia-User': encodeURIComponent(localStorage.getItem('pav_user') || '') },
      body: opts.body && !(opts.body instanceof FormData) ? JSON.stringify(opts.body) : opts.body,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && !url.includes('/login') && !url.includes('/password')) { showLogin(); throw new Error(data.error); }
    if (!res.ok) throw new Error(data.error || 'Algo salió mal');
    return data;
  }
  const money = n => `${D.settings.currency || '$'}${(Number(n) || 0).toLocaleString('es', { maximumFractionDigits: 2 })}`;
  const catName = id => (D.categories.find(c => c.id === id) || {}).name || 'Sin categoría';
  const today = () => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: D.settings.timezone || 'America/Bogota' }).format(new Date()); } catch { return new Date().toLocaleDateString('en-CA'); } };
  const fmtDate = d => d ? new Date(d + 'T12:00').toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  // Achica las fotos grandes antes de subirlas (máx. 1800 px) para que la página cargue rápido
  async function shrink(file, MAX = 1800) {
    if (file.type === 'image/gif' || !window.createImageBitmap) return file;
    let bmp;
    try { bmp = await createImageBitmap(file); } catch { return file; }
    const scale = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 900 * 1024) return file;
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  }

  async function uploadFile(original, max) {
    const file = await shrink(original, max);
    const fd = new FormData(); fd.append('image', file);
    const r = await api('/api/admin/upload', { method: 'POST', body: fd });
    return r.url;
  }

  /* ---------- Sesión ---------- */
  function showLogin() { $('#app').hidden = true; $('#login').hidden = false; $('#login input').focus(); }
  async function showApp() {
    D = await api('/api/admin/data');
    $('#login').hidden = true; $('#app').hidden = false;
    go(view);
  }
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = e.target.querySelector('button'); btn.disabled = true;
    $('#loginError').hidden = true;
    try {
      await api('/api/login', { method: 'POST', body: { password: e.target.password.value } });
      e.target.reset();
      await showApp();
    } catch (err) { $('#loginError').textContent = err.message; $('#loginError').hidden = false; }
    btn.disabled = false;
  });
  $('#logout').addEventListener('click', async () => { await api('/api/logout', { method: 'POST' }); showLogin(); });

  /* ---------- Navegación ---------- */
  const TITLES = { requests: 'Joyas a medida', dashboard: 'Inicio', products: 'Productos', promotions: 'Promociones', categories: 'Categorías', settings: 'Mi página', account: 'Contraseña' };
  const VIEWS = {};
  function go(v) {
    if (!VIEWS[v]) v = 'dashboard';
    view = v;
    if (location.hash.slice(1) !== v) history.replaceState(null, '', '#' + v);
    document.querySelectorAll('.menu button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
    $('#viewTitle').textContent = TITLES[v];
    $('#sidebar').classList.remove('open');
    $('#topActions').innerHTML = '';
    updateBadge();
    VIEWS[v]();
    window.scrollTo(0, 0);
  }
  $('.menu').addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(b.dataset.view); });
  $('#hamburger').addEventListener('click', e => { e.stopPropagation(); $('#sidebar').classList.toggle('open'); });
  document.addEventListener('click', e => { if (!e.target.closest('#sidebar')) $('#sidebar').classList.remove('open'); });

  function topButton(label, fn, cls = 'btn-gold', icon = '+') {
    const b = document.createElement('button');
    b.className = 'btn ' + cls; b.innerHTML = `${icon} <span>${label}</span>`; b.onclick = fn;
    $('#topActions').appendChild(b);
  }

  /* ---------- Inicio ---------- */
  function dashboard() {
    const live = D.promotions.filter(promoLive).length;
    const visible = D.products.filter(p => p.visible !== false).length;
    const out = D.products.filter(p => p.available === false).length;
    $('#content').innerHTML = `
      ${D.usingDefaultPassword ? `<div class="alert"><p>🔒 Estás usando la contraseña inicial. Te recomendamos cambiarla.</p><button class="btn btn-primary" data-go="account">Cambiar contraseña</button></div>` : ''}
      ${!D.designerReady ? `<div class="alert"><p>✧ La diseñadora de joyas a medida aún no está activa: falta la clave de Claude (ANTHROPIC_API_KEY) en Vercel. Mira el archivo README para activarla.</p></div>` : ''}
      ${!D.settings.whatsapp ? `<div class="alert"><p>📱 Agrega tu número de WhatsApp para que tus clientes puedan hacerte pedidos.</p><button class="btn btn-primary" data-go="settings">Agregar WhatsApp</button></div>` : ''}
      <div class="stats">
        <div class="stat" data-go="requests"><b>${newRequests()}</b><span>Solicitudes a medida nuevas</span></div>
        <div class="stat" data-go="products"><b>${visible}</b><span>Productos publicados</span></div>
        <div class="stat" data-go="promotions"><b>${live}</b><span>Promociones activas</span></div>
        <div class="stat" data-go="categories"><b>${D.categories.length}</b><span>Categorías</span></div>
        <div class="stat" data-go="products"><b>${out}</b><span>Agotados</span></div>
      </div>
      <div class="panel">
        <h3>¿Qué quieres hacer hoy?</h3>
        <div class="quick">
          <button data-act="newProduct"><i>◈</i><div>Subir un producto<small>Foto, precio y descripción</small></div></button>
          <button data-act="newPromo"><i>✦</i><div>Crear una promoción<small>Descuentos, códigos, fechas</small></div></button>
          <button data-go="settings"><i>✎</i><div>Editar mi página<small>Textos, portada, contacto</small></div></button>
          <button onclick="window.open('/','_blank')"><i>↗</i><div>Ver mi página<small>Así la ven tus clientes</small></div></button>
        </div>
      </div>
      <div class="panel tips">
        <h3>Consejos rápidos</h3>
        <ol>
          <li><b>Precio de oferta:</b> si lo llenas, la joya aparece con el precio tachado y la etiqueta de descuento.</li>
          <li><b>Destacado:</b> los productos destacados salen arriba, en la sección "Destacados".</li>
          <li><b>Agotado:</b> apaga "Disponible" y el producto se mostrará como agotado, sin borrarlo.</li>
          <li><b>Promociones con fecha:</b> si pones fechas, la promoción aparece y desaparece sola.</li>
          <li>Usa fotos cuadradas o verticales, con buena luz y fondo limpio. ¡Se ven mucho mejor!</li>
        </ol>
      </div>`;
  }
  $('#content').addEventListener('click', e => {
    const g = e.target.closest('[data-go]'); if (g) return go(g.dataset.go);
    const a = e.target.closest('[data-act]');
    if (a) { if (a.dataset.act === 'newProduct') { go('products'); editProduct(); } else { go('promotions'); editPromo(); } }
  });

  /* ---------- Formularios ---------- */
  // Campos: { key, label, type, hint, options, required, placeholder }
  function fieldHtml(f, val) {
    const v = val ?? '';
    const label = `<span>${esc(f.label)}${f.required ? ' *' : ''}</span>`;
    const hint = f.hint ? `<small>${esc(f.hint)}</small>` : '';
    switch (f.type) {
      case 'textarea': return `<label class="field">${label}<textarea name="${f.key}" placeholder="${esc(f.placeholder || '')}">${esc(v)}</textarea>${hint}</label>`;
      case 'money': return `<label class="field">${label}<div class="money"><em>${esc(D.settings.currency || '$')}</em><input type="number" step="0.01" min="0" name="${f.key}" value="${esc(v)}" placeholder="${esc(f.placeholder || '')}"></div>${hint}</label>`;
      case 'select': return `<label class="field">${label}<select name="${f.key}">${f.options.map(o => `<option value="${esc(o.value)}" ${o.value === v ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>${hint}</label>`;
      case 'switch': return `<label class="switch"><input type="checkbox" name="${f.key}" ${v ? 'checked' : ''}><span class="track"></span><span>${esc(f.label)}${f.hint ? ` <small class="hint">· ${esc(f.hint)}</small>` : ''}</span></label>`;
      case 'images': case 'image': return `<div class="field">${label}<div class="images ${f.type === 'image' ? 'img-wide' : ''}" data-images="${f.key}" data-multi="${f.type === 'images'}"></div>${hint}</div>`;
      default: return `<label class="field">${label}<input type="${f.type || 'text'}" name="${f.key}" value="${esc(v)}" placeholder="${esc(f.placeholder || '')}" ${f.type === 'number' ? 'step="1"' : ''}>${hint}</label>`;
    }
  }
  function layoutHtml(layout, data) {
    return layout.map(r => {
      if (typeof r === 'string') return `<h3 class="group-title">${esc(r)}</h3>`;
      if (r.switches) return `<div class="switches">${r.switches.map(f => fieldHtml({ ...f, type: 'switch' }, data[f.key])).join('')}</div>`;
      if (Array.isArray(r)) return `<div class="row">${r.map(f => fieldHtml(f, data[f.key])).join('')}</div>`;
      return fieldHtml(r, data[r.key]);
    }).join('');
  }
  const allFields = layout => layout.flatMap(r => typeof r === 'string' ? [] : r.switches ? r.switches.map(f => ({ ...f, type: 'switch' })) : Array.isArray(r) ? r : [r]);

  // Gestor de imágenes (subida con clic o arrastrando)
  function mountImages(root, images) {
    const state = {};
    root.querySelectorAll('[data-images]').forEach(box => {
      const key = box.dataset.images, multi = box.dataset.multi === 'true';
      state[key] = multi ? [...(images[key] || [])] : images[key] ? [images[key]] : [];
      const render = () => {
        box.innerHTML = state[key].map((u, i) => `
          <div class="img-tile" style="background-image:url('${esc(u)}')">
            ${multi && i === 0 && state[key].length > 1 ? '<span class="main-tag">Principal</span>' : ''}
            ${multi && i > 0 ? `<button type="button" class="mv" data-mv="${i}" title="Hacer principal">★</button>` : ''}
            <button type="button" class="rm" data-rm="${i}" title="Quitar">×</button>
          </div>`).join('') +
          (multi || !state[key].length ? `<label class="img-add"><input type="file" accept="image/*" ${multi ? 'multiple' : ''} hidden><div><b>+</b>${multi ? 'Agregar fotos' : 'Subir imagen'}</div></label>${window.PavCamera ? '<button type="button" class="img-add img-cam" data-cam><div><b>◉</b>Tomar foto</div></button>' : ''}` : '');
        const input = box.querySelector('input[type=file]');
        if (input) input.onchange = () => add([...input.files]);
      };
      const add = async files => {
        files = files.filter(f => f.type.startsWith('image/'));
        if (!files.length) return;
        toast('Subiendo imagen…');
        for (const f of files) {
          try { const url = await uploadFile(f, multi ? 1400 : /^(hero|about)/.test(key) ? 2200 : 1800); multi ? state[key].push(url) : (state[key] = [url]); render(); }
          catch (err) { toast(err.message, true); }
        }
        toast('Imagen lista ✓');
      };
      box.addEventListener('click', e => {
        if (e.target.closest('[data-cam]')) return PavCamera.open({ title: 'Tomar foto' }).then(f => f && add([f]));
        const rm = e.target.closest('[data-rm]'); if (rm) { state[key].splice(+rm.dataset.rm, 1); render(); }
        const mv = e.target.closest('[data-mv]'); if (mv) { const [x] = state[key].splice(+mv.dataset.mv, 1); state[key].unshift(x); render(); }
      });
      box.addEventListener('dragover', e => { e.preventDefault(); box.querySelector('.img-add')?.classList.add('drag'); });
      box.addEventListener('dragleave', () => box.querySelector('.img-add')?.classList.remove('drag'));
      box.addEventListener('drop', e => { e.preventDefault(); box.querySelector('.img-add')?.classList.remove('drag'); add([...e.dataTransfer.files]); });
      render();
    });
    return key => state[key];
  }

  function readForm(form, layout, getImages) {
    const out = {};
    for (const f of allFields(layout)) {
      if (f.type === 'switch') out[f.key] = form.elements[f.key].checked;
      else if (f.type === 'images') out[f.key] = getImages(f.key);
      else if (f.type === 'image') out[f.key] = getImages(f.key)[0] || '';
      else out[f.key] = form.elements[f.key].value.trim();
    }
    return out;
  }

  // Ventana modal genérica
  function openModal({ title, layout, data, onSave, onDelete }) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = `<div class="form">${layoutHtml(layout, data)}</div>`;
    const getImages = mountImages($('#modalBody'), data);
    $('#modalDelete').hidden = !onDelete;
    $('#modalDelete').onclick = async () => {
      if (!confirm('¿Seguro que quieres eliminarlo? Esto no se puede deshacer.')) return;
      try { await onDelete(); closeModal(); toast('Eliminado'); } catch (err) { toast(err.message, true); }
    };
    $('#modalForm').onsubmit = async e => {
      e.preventDefault();
      const values = readForm(e.target, layout, getImages);
      const missing = allFields(layout).find(f => f.required && !values[f.key]);
      if (missing) { toast(`Falta completar: ${missing.label}`, true); e.target.elements[missing.key]?.focus(); return; }
      const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
      try { await onSave(values); closeModal(); toast('Guardado ✓'); } catch (err) { toast(err.message, true); }
      btn.disabled = false;
    };
    $('#modal').hidden = false;
    setTimeout(() => $('#modalBody input[type=text]')?.focus(), 50);
  }
  function closeModal() { $('#modal').hidden = true; }
  document.querySelectorAll('#modal [data-close]').forEach(el => el.addEventListener('click', closeModal));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });

  async function saveItem(collection, item, values) {
    if (item && item.id) {
      const r = await api(`/api/admin/${collection}/${item.id}`, { method: 'PUT', body: values });
      Object.assign(item, r);
    } else {
      const r = await api(`/api/admin/${collection}`, { method: 'POST', body: values });
      D[collection].unshift(r);
    }
    go(view);
  }
  async function deleteItem(collection, item) {
    await api(`/api/admin/${collection}/${item.id}`, { method: 'DELETE' });
    D[collection] = D[collection].filter(x => x.id !== item.id);
    if (collection === 'categories') D.products.forEach(p => { if (p.categoryId === item.id) p.categoryId = ''; });
    go(view);
  }
  async function quickToggle(collection, item, key, value) {
    try { Object.assign(item, await api(`/api/admin/${collection}/${item.id}`, { method: 'PUT', body: { [key]: value } })); toast('Guardado ✓'); go(view); }
    catch (err) { toast(err.message, true); }
  }

  /* ---------- Productos ---------- */
  let prodFilter = { q: '', cat: '' };
  const catOptions = (empty = 'Sin categoría') => [{ value: '', label: empty }, ...D.categories.map(c => ({ value: c.id, label: c.name }))];

  function products() {
    topButton('Nuevo producto', () => editProduct());
    const list = D.products.filter(p =>
      (!prodFilter.cat || p.categoryId === prodFilter.cat) &&
      (!prodFilter.q || p.name.toLowerCase().includes(prodFilter.q.toLowerCase())));
    $('#content').innerHTML = D.products.length ? `
      <div class="list-tools">
        <input type="search" id="pq" placeholder="Buscar producto…" value="${esc(prodFilter.q)}">
        <select id="pc">${catOptions('Todas las categorías').map(o => `<option value="${esc(o.value)}" ${o.value === prodFilter.cat ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>
      </div>
      <div class="items">${list.map(p => `
        <div class="item" data-id="${esc(p.id)}">
          <div class="thumb" style="${p.images && p.images[0] ? `background-image:url('${esc(p.images[0])}')` : ''}">${p.images && p.images[0] ? '' : '◈'}</div>
          <div>
            <div class="item-title">${esc(p.name)}</div>
            <div class="item-sub">
              <span>${p.salePrice ? `<b>${money(p.salePrice)}</b> <s>${money(p.price)}</s>` : money(p.price)}</span>
              <span class="pill">${esc(catName(p.categoryId))}</span>
              ${p.featured ? '<span class="pill gold">★ Destacado</span>' : ''}
              ${p.available === false ? '<span class="pill off">Agotado</span>' : ''}
            </div>
          </div>
          <div class="item-actions">
            <label class="switch" data-stop title="Mostrar u ocultar en la página"><input type="checkbox" data-toggle="visible" ${p.visible !== false ? 'checked' : ''}><span class="track"></span><span>${p.visible !== false ? 'Visible' : 'Oculto'}</span></label>
          </div>
        </div>`).join('') || '<p class="empty-state">No hay productos con ese filtro.</p>'}
      </div>` : emptyState('Aún no tienes productos', 'Sube tu primera joya con foto y precio.', 'Subir producto', 'newp');

    $('#pq')?.addEventListener('input', e => { prodFilter.q = e.target.value; const pos = e.target.selectionStart; products(); const i = $('#pq'); i.focus(); i.setSelectionRange(pos, pos); });
    $('#pc')?.addEventListener('change', e => { prodFilter.cat = e.target.value; products(); });
    bindList('products', editProduct);
  }

  function emptyState(title, text, btn, id) {
    setTimeout(() => $('#' + id)?.addEventListener('click', () => view === 'products' ? editProduct() : view === 'promotions' ? editPromo() : editCategory()));
    return `<div class="empty-state"><h3>${esc(title)}</h3><p>${esc(text)}</p><button class="btn btn-gold" id="${id}">+ ${esc(btn)}</button></div>`;
  }

  function bindList(collection, editFn) {
    document.querySelectorAll('.item').forEach(row => {
      const item = D[collection].find(x => x.id === row.dataset.id);
      row.addEventListener('click', e => {
        if (e.target.closest('[data-stop]')) return;
        editFn(item);
      });
      row.querySelectorAll('[data-toggle]').forEach(t =>
        t.addEventListener('change', () => quickToggle(collection, item, t.dataset.toggle, t.checked)));
    });
  }

  function editProduct(item) {
    const data = item || { visible: true, available: true, featured: false, images: [], categoryId: prodFilter.cat || '' };
    const layout = [
      { key: 'images', label: 'Fotos', type: 'images', hint: 'Puedes subir varias. La primera es la principal (toca ★ para cambiarla). También puedes arrastrarlas aquí.' },
      { key: 'name', label: 'Nombre', required: true, placeholder: 'Ej: Anillo Solitario Aurora' },
      [{ key: 'price', label: 'Precio', type: 'money', required: true, placeholder: '0' },
       { key: 'salePrice', label: 'Precio de oferta', type: 'money', hint: 'Opcional. Déjalo vacío si no tiene descuento.' }],
      [{ key: 'categoryId', label: 'Categoría', type: 'select', options: catOptions() },
       { key: 'material', label: 'Material', placeholder: 'Ej: Plata 925, Oro 18k…' }],
      { key: 'description', label: 'Descripción', type: 'textarea', placeholder: 'Cuenta los detalles: medidas, piedra, ocasión ideal…' },
      { switches: [
        { key: 'visible', label: 'Visible en la página' },
        { key: 'available', label: 'Disponible', hint: 'apágalo si está agotado' },
        { key: 'featured', label: 'Destacado' }] },
    ];
    openModal({
      title: item ? 'Editar producto' : 'Nuevo producto', layout, data,
      onSave: v => {
        if (v.salePrice && Number(v.salePrice) >= Number(v.price)) throw new Error('El precio de oferta debe ser menor que el precio normal');
        return saveItem('products', item, v);
      },
      onDelete: item && (() => deleteItem('products', item)),
    });
  }

  /* ---------- Promociones ---------- */
  function promoLive(p) {
    const t = today();
    return p.active && (!p.startDate || t >= p.startDate) && (!p.endDate || t <= p.endDate);
  }
  function promoStatus(p) {
    const t = today();
    if (!p.active) return '<span class="pill">Apagada</span>';
    if (p.startDate && t < p.startDate) return `<span class="pill gold">Empieza ${fmtDate(p.startDate)}</span>`;
    if (p.endDate && t > p.endDate) return '<span class="pill off">Terminó</span>';
    return '<span class="pill on">● En la página</span>';
  }
  function promotions() {
    topButton('Nueva promoción', () => editPromo());
    $('#content').innerHTML = D.promotions.length ? `<div class="items">${D.promotions.map(p => `
      <div class="item" data-id="${esc(p.id)}">
        <div class="thumb" style="${p.image ? `background-image:url('${esc(p.image)}')` : ''}">${p.image ? '' : esc(p.badge || '✦')}</div>
        <div>
          <div class="item-title">${esc(p.title)}</div>
          <div class="item-sub">
            ${promoStatus(p)}
            ${p.code ? `<span>Código: <b>${esc(p.code)}</b></span>` : ''}
            ${p.startDate || p.endDate ? `<span>${p.startDate ? fmtDate(p.startDate) : 'Desde ya'} → ${p.endDate ? fmtDate(p.endDate) : 'sin fin'}</span>` : ''}
          </div>
        </div>
        <div class="item-actions">
          <label class="switch" data-stop title="Encender o apagar"><input type="checkbox" data-toggle="active" ${p.active ? 'checked' : ''}><span class="track"></span><span>${p.active ? 'Encendida' : 'Apagada'}</span></label>
        </div>
      </div>`).join('')}</div>`
      : emptyState('Aún no tienes promociones', 'Crea una promo con descuento, código y fechas.', 'Crear promoción', 'newpr');
    bindList('promotions', editPromo);
  }
  function editPromo(item) {
    const data = item || { active: true };
    const layout = [
      { key: 'title', label: 'Título', required: true, placeholder: 'Ej: Especial Día de las Madres' },
      { key: 'description', label: 'Descripción', type: 'textarea', placeholder: 'Ej: 15% de descuento en todos los collares.' },
      [{ key: 'badge', label: 'Etiqueta', placeholder: 'Ej: -15%, 2x1, Envío gratis', hint: 'Texto corto y llamativo.' },
       { key: 'code', label: 'Código de descuento', placeholder: 'Ej: MAMA15', hint: 'Opcional.' }],
      [{ key: 'startDate', label: 'Empieza', type: 'date', hint: 'Vacío = desde hoy' },
       { key: 'endDate', label: 'Termina', type: 'date', hint: 'Vacío = sin fecha de fin' }],
      { key: 'categoryId', label: 'Enlazar a una categoría', type: 'select', options: catOptions('Ninguna'), hint: 'Muestra un botón "Ver …" que lleva a esa categoría.' },
      { key: 'image', label: 'Imagen', type: 'image', hint: 'Opcional. Horizontal se ve mejor.' },
      { switches: [{ key: 'active', label: 'Promoción encendida' }] },
    ];
    openModal({
      title: item ? 'Editar promoción' : 'Nueva promoción', layout, data,
      onSave: v => {
        if (v.startDate && v.endDate && v.endDate < v.startDate) throw new Error('La fecha de fin es antes que la de inicio');
        return saveItem('promotions', item, v);
      },
      onDelete: item && (() => deleteItem('promotions', item)),
    });
  }

  /* ---------- Categorías ---------- */
  function categories() {
    topButton('Nueva categoría', () => editCategory());
    const sorted = [...D.categories].sort((a, b) => (a.order || 0) - (b.order || 0));
    $('#content').innerHTML = sorted.length ? `
      <p class="hint" style="margin-bottom:14px">Las categorías agrupan tus joyas (ej: Anillos, Collares). Aparecen como filtros en la tienda.</p>
      <div class="items">${sorted.map(c => {
        const n = D.products.filter(p => p.categoryId === c.id).length;
        return `<div class="item" data-id="${esc(c.id)}"><div class="thumb">▤</div>
          <div><div class="item-title">${esc(c.name)}</div><div class="item-sub"><span>${n} producto${n === 1 ? '' : 's'}</span><span>Orden: ${c.order || 0}</span></div></div><div></div></div>`;
      }).join('')}</div>`
      : emptyState('Sin categorías', 'Crea categorías como Anillos, Collares, Aretes…', 'Crear categoría', 'newc');
    bindList('categories', editCategory);
  }
  function editCategory(item) {
    const data = item || { order: D.categories.length + 1 };
    openModal({
      title: item ? 'Editar categoría' : 'Nueva categoría', data,
      layout: [{ key: 'name', label: 'Nombre', required: true, placeholder: 'Ej: Anillos' },
               { key: 'order', label: 'Orden', type: 'number', hint: 'Número menor = aparece primero.' },
               { key: 'image', label: 'Foto de la categoría', type: 'image', hint: 'Opcional. Se muestra en "Compra por categoría". Si no subes una, se usa la foto de un producto. Vertical se ve mejor.' }],
      onSave: v => saveItem('categories', item, v),
      onDelete: item && (() => deleteItem('categories', item)),
    });
  }

  /* ---------- Mi página ---------- */
  const SETTINGS_LAYOUT = [
    'Marca',
    [{ key: 'storeName', label: 'Nombre (logo)', required: true }, { key: 'tagline', label: 'Texto debajo del logo', placeholder: 'Joyería' }],
    { key: 'announcement', label: 'Barra de anuncio (arriba de todo)', placeholder: 'Ej: Envío gratis en compras mayores a $100', hint: 'Déjalo vacío para ocultarla.' },
    'Portada',
    { key: 'heroKicker', label: 'Texto pequeño sobre el título', placeholder: 'Ej: Nueva colección' },
    { key: 'heroTitle', label: 'Título principal' },
    { key: 'heroSubtitle', label: 'Subtítulo', type: 'textarea' },
    { key: 'heroButton', label: 'Texto del botón' },
    { key: 'heroImage', label: 'Foto de portada', type: 'image', hint: 'Recomendado: foto horizontal grande (1920×1080), con la joya a un lado y espacio libre abajo a la izquierda para el texto.' },
    'Franja de servicios (debajo de la portada)',
    [{ key: 'service1Title', label: 'Servicio 1', placeholder: 'Envío seguro' }, { key: 'service1Text', label: 'Detalle', placeholder: 'A todo el país' }],
    [{ key: 'service2Title', label: 'Servicio 2', placeholder: 'Empaque de regalo' }, { key: 'service2Text', label: 'Detalle' }],
    [{ key: 'service3Title', label: 'Servicio 3', placeholder: 'Atención personalizada' }, { key: 'service3Text', label: 'Detalle' }],
    [{ key: 'service4Title', label: 'Servicio 4', placeholder: 'Calidad garantizada' }, { key: 'service4Text', label: 'Detalle', hint: 'Deja el nombre vacío para ocultar un servicio.' }],
    'Joyas a medida (diseñadora con inteligencia artificial)',
    { switches: [{ key: 'customEnabled', label: 'Mostrar "Crea tu joya" en la página' }] },
    [{ key: 'customKicker', label: 'Texto pequeño', placeholder: 'Exclusivo PAVELIA' }, { key: 'customTitle', label: 'Título', placeholder: 'Crea una joya única' }],
    { key: 'customIntro', label: 'Texto de presentación', type: 'textarea' },
    { key: 'customGuide', label: 'Información para la diseñadora', type: 'textarea', placeholder: 'Ej: Trabajamos plata 925, oro 10k, 14k y 18k y oro rosa. Piedras: circonias, zafiros, esmeraldas. Grabado láser incluido. Anillos personalizados desde $150 en plata y desde $600 en oro. Entrega en 2 a 3 semanas.', hint: 'Lo que la diseñadora debe saber: materiales que trabajas, piedras, servicios, rangos de precio de referencia y tiempos de entrega. Si no escribes precios, nunca los menciona.' },
    'Sobre nosotros',
    { key: 'aboutTitle', label: 'Título' },
    { key: 'aboutText', label: 'Texto', type: 'textarea' },
    { key: 'aboutImage', label: 'Foto', type: 'image' },
    'Contacto y pedidos',
    [{ key: 'whatsapp', label: 'WhatsApp', type: 'tel', placeholder: 'Ej: +52 55 1234 5678', hint: 'Con código de país. Aquí te llegan los pedidos.' },
     { key: 'whatsappMessage', label: 'Mensaje inicial de WhatsApp', placeholder: 'Hola PAVELIA, me interesa:' }],
    [{ key: 'phone', label: 'Teléfono', type: 'tel' }, { key: 'email', label: 'Correo', type: 'email' }],
    { key: 'address', label: 'Dirección' },
    { key: 'hours', label: 'Horario' },
    'Redes sociales',
    [{ key: 'instagram', label: 'Instagram', placeholder: '@pavelia' }, { key: 'facebook', label: 'Facebook', placeholder: 'pavelia o enlace' }],
    [{ key: 'tiktok', label: 'TikTok', placeholder: '@pavelia' }, { key: 'currency', label: 'Símbolo de moneda', placeholder: '$', hint: 'Ej: $, S/, Q, €, Bs' }],
    { key: 'timezone', label: 'País / zona horaria', type: 'select', hint: 'Sirve para que las promociones empiecen y terminen a la medianoche de tu país.', options: [
      ['America/Mexico_City', 'México'], ['America/Guatemala', 'Guatemala, Honduras, El Salvador, Nicaragua, Costa Rica'], ['America/Panama', 'Panamá'],
      ['America/Bogota', 'Colombia, Perú, Ecuador'], ['America/Caracas', 'Venezuela, Bolivia, Puerto Rico'], ['America/Santo_Domingo', 'República Dominicana'],
      ['America/Santiago', 'Chile'], ['America/Asuncion', 'Paraguay'], ['America/Argentina/Buenos_Aires', 'Argentina'], ['America/Montevideo', 'Uruguay'],
      ['America/Sao_Paulo', 'Brasil (São Paulo)'], ['America/New_York', 'Estados Unidos (Este)'], ['America/Los_Angeles', 'Estados Unidos (Pacífico)'], ['Europe/Madrid', 'España'],
    ].map(([value, label]) => ({ value, label })) },
    { key: 'footerText', label: 'Texto del pie de página' },
  ];
  function settings() {
    $('#content').innerHTML = `<form id="settingsForm" class="panel"><div class="form">${layoutHtml(SETTINGS_LAYOUT, D.settings)}</div>
      <div class="save-bar"><button class="btn btn-primary">Guardar cambios</button></div></form>`;
    const getImages = mountImages($('#settingsForm'), D.settings);
    $('#settingsForm').addEventListener('submit', async e => {
      e.preventDefault();
      const v = readForm(e.target, SETTINGS_LAYOUT, getImages);
      if (!v.storeName) return toast('El nombre no puede quedar vacío', true);
      const btn = e.target.querySelector('.save-bar button'); btn.disabled = true;
      try { D.settings = await api('/api/admin/settings', { method: 'PUT', body: v }); toast('Página actualizada ✓'); }
      catch (err) { toast(err.message, true); }
      btn.disabled = false;
    });
  }

  /* ---------- Joyas a medida ---------- */
  const STATUS = {
    nuevo: ['Nuevo', 'gold'], contactado: ['Contactado', ''], cotizado: ['Cotizado', ''],
    en_produccion: ['En producción', 'on'], entregado: ['Entregado', 'on'], cancelado: ['Cancelado', 'off'],
  };
  const newRequests = () => (D.requests || []).filter(r => r.status === 'nuevo').length;
  function updateBadge() {
    const n = D ? newRequests() : 0;
    $('#reqBadge').hidden = !n; $('#reqBadge').textContent = n;
  }
  const svgSrc = svg => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const waTo = (phone, text) => `https://wa.me/${String(phone).replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
  let reqFilter = 'todos';

  function requests() {
    const all = D.requests || [];
    const list = all.filter(r => reqFilter === 'todos' || r.status === reqFilter);
    $('#content').innerHTML = `
      <p class="hint" style="margin-bottom:14px">Aquí llegan los diseños que tus clientes crean con la diseñadora en "Crea tu joya". Contáctalos por WhatsApp y cambia el estado a medida que avanzas.</p>
      <div class="list-tools"><select id="rf">
        <option value="todos">Todas (${all.length})</option>
        ${Object.entries(STATUS).map(([k, [l]]) => `<option value="${k}" ${k === reqFilter ? 'selected' : ''}>${l} (${all.filter(r => r.status === k).length})</option>`).join('')}
      </select></div>
      ${list.length ? `<div class="items">${list.map(r => `
        <div class="item" data-id="${esc(r.id)}">
          <div class="thumb" style="${r.proposal && r.proposal.svg ? `background-image:url('${svgSrc(r.proposal.svg)}')` : ''}">${r.proposal && r.proposal.svg ? '' : '✧'}</div>
          <div>
            <div class="item-title">${esc(r.proposal ? r.proposal.title : r.pieceType)} · ${esc(r.name)}</div>
            <div class="item-sub">
              <span class="pill ${STATUS[r.status] ? STATUS[r.status][1] : ''}">${STATUS[r.status] ? STATUS[r.status][0] : esc(r.status)}</span>
              <span>${esc(r.pieceType)}</span>
              <span>${new Date(r.createdAt).toLocaleDateString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
            </div>
          </div>
          <div class="item-actions"><a class="btn btn-ghost" data-stop href="${esc(waTo(r.phone, `Hola ${r.name}, te escribimos de ${D.settings.storeName || 'PAVELIA'} por tu diseño "${r.proposal ? r.proposal.title : r.pieceType}".`))}" target="_blank" rel="noopener">WhatsApp</a></div>
        </div>`).join('')}</div>`
      : `<div class="empty-state"><h3>${all.length ? 'No hay solicitudes con ese estado' : 'Aún no hay solicitudes'}</h3><p>Cuando un cliente diseñe su joya y la solicite, aparecerá aquí.</p></div>`}`;
    $('#rf').addEventListener('change', e => { reqFilter = e.target.value; requests(); });
    document.querySelectorAll('.item').forEach(row => row.addEventListener('click', e => {
      if (e.target.closest('[data-stop]')) return;
      openRequest(all.find(r => r.id === row.dataset.id));
    }));
  }

  function openRequest(r) {
    const p = r.proposal;
    const spec = p ? [['Pieza', p.pieceType], ['Metal', p.metal], ['Medida', p.size], ['Piedras', p.stones], ['Grabado', p.engraving], ['Acabado', p.finish]].filter(([, v]) => v) : [];
    $('#modalTitle').textContent = p ? p.title : `${r.pieceType} a medida`;
    $('#modalBody').innerHTML = `<div class="form">
      ${p && p.svg ? `<img class="req-sketch" src="${svgSrc(p.svg)}" alt="Boceto">` : ''}
      ${p ? `<p>${esc(p.summary)}</p><dl class="req-specs">${spec.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
        ${p.details && p.details.length ? `<ul class="req-details">${p.details.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}` : '<p class="hint">El cliente envió la solicitud antes de recibir una propuesta. Revisa la conversación.</p>'}
      ${r.image ? `<div class="field"><span>Imagen del cliente (logo / inspiración)</span><a href="${esc(r.image)}" target="_blank" rel="noopener"><img class="req-logo" src="${esc(r.image)}" alt=""></a></div>` : ''}
      ${window.PAV && PAV.newOrderFromRequest ? '<button type="button" class="btn btn-ghost" id="toOrder">⚒ Crear orden de taller con este diseño</button>' : ''}
      <h3 class="group-title">Cliente</h3>
      <dl class="req-specs"><dt>Nombre</dt><dd>${esc(r.name)}</dd><dt>WhatsApp</dt><dd><a href="${esc(waTo(r.phone, `Hola ${r.name}, te escribimos de ${D.settings.storeName || 'PAVELIA'} por tu diseño.`))}" target="_blank" rel="noopener">${esc(r.phone)} ↗</a></dd>
        ${r.email ? `<dt>Correo</dt><dd><a href="mailto:${esc(r.email)}">${esc(r.email)}</a></dd>` : ''}
        ${r.notes ? `<dt>Comentarios</dt><dd>${esc(r.notes)}</dd>` : ''}</dl>
      <div class="row">
        <label class="field"><span>Estado</span><select name="status">${Object.entries(STATUS).map(([k, [l]]) => `<option value="${k}" ${k === r.status ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <span></span>
      </div>
      <label class="field"><span>Notas internas</span><textarea name="adminNotes" placeholder="Precio cotizado, anticipo, fecha de entrega…">${esc(r.adminNotes || '')}</textarea><small>Solo tú ves estas notas.</small></label>
      <details class="req-chat"><summary>Ver conversación con la diseñadora (${(r.transcript || []).length} mensajes)</summary>
        ${(r.transcript || []).map(m => `<p class="${m.role}"><b>${m.role === 'user' ? esc(r.name) : 'Diseñadora'}:</b> ${esc(m.text)}</p>`).join('')}
      </details>
    </div>`;
    const toOrder = $('#toOrder');
    if (toOrder) toOrder.onclick = () => { closeModal(); go('inv-orders'); PAV.newOrderFromRequest(r.id); };
    $('#modalDelete').hidden = false;
    $('#modalDelete').onclick = async () => {
      if (!confirm('¿Eliminar esta solicitud?')) return;
      try { await api(`/api/admin/requests/${r.id}`, { method: 'DELETE' }); D.requests = D.requests.filter(x => x !== r); closeModal(); toast('Eliminada'); go('requests'); }
      catch (err) { toast(err.message, true); }
    };
    $('#modalForm').onsubmit = async e => {
      e.preventDefault();
      try {
        Object.assign(r, await api(`/api/admin/requests/${r.id}`, { method: 'PUT', body: { status: e.target.status.value, adminNotes: e.target.adminNotes.value } }));
        closeModal(); toast('Guardado ✓'); go('requests');
      } catch (err) { toast(err.message, true); }
    };
    $('#modal').hidden = false;
  }

  /* ---------- Contraseña ---------- */
  function account() {
    $('#content').innerHTML = `<form id="pwForm" class="panel" style="max-width:480px"><div class="form">
      <label class="field"><span>Contraseña actual</span><input type="password" name="current" autocomplete="current-password" required></label>
      <label class="field"><span>Nueva contraseña</span><input type="password" name="next" autocomplete="new-password" minlength="8" required><small>Mínimo 8 caracteres.</small></label>
      <label class="field"><span>Repite la nueva contraseña</span><input type="password" name="again" autocomplete="new-password" required></label>
      <button class="btn btn-primary">Cambiar contraseña</button></div></form>`;
    $('#pwForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      if (f.next.value !== f.again.value) return toast('Las contraseñas nuevas no coinciden', true);
      try {
        await api('/api/admin/password', { method: 'PUT', body: { current: f.current.value, next: f.next.value } });
        D.usingDefaultPassword = false; f.reset(); toast('Contraseña cambiada ✓');
      } catch (err) { toast(err.message, true); }
    });
  }

  /* ---------- Conexión con otros módulos (inventario) ---------- */
  Object.assign(VIEWS, { dashboard, products, promotions, categories, settings, account, requests });
  window.PAV = {
    $, esc, api, toast, money, today, fmtDate, uploadFile, mountImages, go, topButton,
    get D() { return D; }, get view() { return view; },
    register(name, title, fn) { VIEWS[name] = fn; TITLES[name] = title; },
  };
  if (location.hash.slice(1)) view = location.hash.slice(1);

  /* ---------- Arranque ---------- */
  api('/api/me').then(r => (r.loggedIn ? showApp() : showLogin())).catch(showLogin);
})();
