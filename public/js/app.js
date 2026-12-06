/* PAVELIA — tienda pública */
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = u => (/^(https?:\/\/|\/uploads\/|\/)/i.test(u || '') ? u : '');

  let S = {}; // configuración
  let products = [], categories = [], promotions = [];
  let activeCat = 'all';
  let bag = JSON.parse(localStorage.getItem('pavelia_bag') || '[]');

  const GEM = '<svg viewBox="0 0 100 100"><path d="M30 22h40l16 20-36 40-36-40z"/><path d="M14 42h72M30 22l8 20 12 40 12-40 8-20M38 42l12-20 12 20"/></svg>';
  const placeholder = (dark) => `<div class="ph${dark ? ' ph-dark' : ''}">${GEM}</div>`;

  const money = n => {
    const v = Number(n) || 0;
    return `${S.currency || '$'}${v.toLocaleString('es', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
  };
  const finalPrice = p => (p.salePrice && p.salePrice < p.price ? p.salePrice : p.price);
  const catName = id => (categories.find(c => c.id === id) || {}).name || '';
  const priceHtml = p => p.salePrice && p.salePrice < p.price
    ? `<span class="now sale">${money(p.salePrice)}</span><span class="old">${money(p.price)}</span>`
    : `<span class="now">${money(p.price)}</span>`;

  const waNumber = () => String(S.whatsapp || '').replace(/\D/g, '');
  const waLink = text => waNumber() ? `https://wa.me/${waNumber()}?text=${encodeURIComponent(text)}` : '';

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(t._t); t._t = setTimeout(() => (t.hidden = true), 2400);
  }

  /* ---------- Carga ---------- */
  async function load() {
    const res = await fetch('/api/public');
    const data = await res.json();
    S = data.settings; products = data.products; categories = data.categories; promotions = data.promotions;
    renderSettings(); renderPromos(); renderChips(); renderProducts(); renderFeatured(); renderBag();
    if (location.hash === '#coleccion' || location.hash === '#promociones') document.querySelector(location.hash)?.scrollIntoView();
  }

  function renderSettings() {
    document.title = `${S.storeName || 'PAVELIA'} · ${S.tagline || 'Joyería'}`;
    document.querySelectorAll('[data-setting]').forEach(el => { el.textContent = S[el.dataset.setting] || ''; });
    const ann = $('#announcement'); ann.textContent = S.announcement || ''; ann.hidden = !S.announcement;

    $('#heroTitle').textContent = S.heroTitle || '';
    $('#heroSubtitle').textContent = S.heroSubtitle || '';
    $('#heroButton').textContent = S.heroButton || 'Ver colección';
    const hm = $('#heroMedia');
    if (safeUrl(S.heroImage)) { hm.innerHTML = `<img src="${esc(S.heroImage)}" alt="">`; hm.classList.add('has-img'); }
    else { hm.innerHTML = `<div class="hero-ornament">${heroOrnament()}</div>`; hm.classList.remove('has-img'); }

    $('#aboutTitle').textContent = S.aboutTitle || '';
    $('#aboutText').textContent = S.aboutText || '';
    $('#aboutMedia').innerHTML = safeUrl(S.aboutImage) ? `<img src="${esc(S.aboutImage)}" alt="${esc(S.aboutTitle)}">` : placeholder();
    $('#footerText').textContent = S.footerText || '';
    $('#year').textContent = new Date().getFullYear();

    const w = waLink(S.whatsappMessage || 'Hola');
    [$('#whatsFloat'), $('#contactWhats')].forEach(a => { a.hidden = !w; if (w) a.href = w; });

    const ic = {
      wa: '<svg viewBox="0 0 24 24"><path d="M4 20l1.3-4A8 8 0 1 1 8 18.8z"/></svg>',
      phone: '<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
      mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
      pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
      clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
      ig: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".6"/></svg>',
    };
    const rows = [];
    if (waNumber()) rows.push(`<li>${ic.wa}<div><small>WhatsApp</small><a href="${esc(w)}" target="_blank" rel="noopener">${esc(S.whatsapp)}</a></div></li>`);
    if (S.phone) rows.push(`<li>${ic.phone}<div><small>Teléfono</small><a href="tel:${esc(S.phone.replace(/[^\d+]/g, ''))}">${esc(S.phone)}</a></div></li>`);
    if (S.email) rows.push(`<li>${ic.mail}<div><small>Correo</small><a href="mailto:${esc(S.email)}">${esc(S.email)}</a></div></li>`);
    if (S.instagram) rows.push(`<li>${ic.ig}<div><small>Instagram</small><a href="${esc(socialUrl('instagram', S.instagram))}" target="_blank" rel="noopener">${esc(handle(S.instagram))}</a></div></li>`);
    if (S.address) rows.push(`<li>${ic.pin}<div><small>Dirección</small>${esc(S.address)}</div></li>`);
    if (S.hours) rows.push(`<li>${ic.clock}<div><small>Horario</small>${esc(S.hours)}</div></li>`);
    $('#contactList').innerHTML = rows.join('');

    const soc = {
      instagram: '<path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4zM17.3 5.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zM12 3.6c2.7 0 3 0 4.1.1 2.7.1 4 1.4 4.1 4.1.1 1.1.1 1.4.1 4.1s0 3-.1 4.1c-.1 2.7-1.4 4-4.1 4.1-1.1.1-1.4.1-4.1.1s-3 0-4.1-.1c-2.7-.1-4-1.4-4.1-4.1C3.7 15 3.6 14.7 3.6 12s0-3 .1-4.1c.1-2.7 1.4-4 4.1-4.1 1.1-.1 1.4-.1 4.2-.1z"/>',
      facebook: '<path d="M14 8.5V6.8c0-.8.2-1.3 1.4-1.3H17V2.6c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v1.9H8v3.2h2.6V21H14v-9.3h2.6l.4-3.2z"/>',
      tiktok: '<path d="M16.6 5.8A4.3 4.3 0 0 1 15.5 3h-3.1v12.4a2.6 2.6 0 1 1-1.8-2.5V9.7a5.7 5.7 0 1 0 4.9 5.7V9.1a7.3 7.3 0 0 0 4.3 1.4V7.4a4.3 4.3 0 0 1-3.2-1.6z"/>',
    };
    $('#socials').innerHTML = Object.keys(soc).filter(k => S[k])
      .map(k => `<a href="${esc(socialUrl(k, S[k]))}" target="_blank" rel="noopener" aria-label="${k}"><svg viewBox="0 0 24 24">${soc[k]}</svg></a>`).join('');
  }

  function handle(v) { v = String(v).trim(); if (/^https?:/.test(v)) return v.replace(/^https?:\/\/(www\.)?[^/]+\//, '@').replace(/\/$/, ''); return v.startsWith('@') ? v : '@' + v; }
  function socialUrl(net, v) {
    v = String(v).trim();
    if (/^https?:\/\//.test(v)) return v;
    const h = v.replace(/^@/, '');
    return { instagram: `https://instagram.com/${h}`, facebook: `https://facebook.com/${h}`, tiktok: `https://www.tiktok.com/@${h}` }[net];
  }

  function heroOrnament() {
    return `<svg viewBox="0 0 400 400" fill="none" stroke="#c9a46a" stroke-width="1">
      <circle cx="200" cy="230" r="130" opacity=".9"/><circle cx="200" cy="230" r="112" opacity=".5"/>
      <path d="M150 70h100l40 50-90 100-90-100z" opacity=".95"/>
      <path d="M110 120h180M150 70l20 50 30 100 30-100 20-50M170 120l30-50 30 50" opacity=".7"/>
      <circle cx="200" cy="230" r="170" stroke-dasharray="2 8" opacity=".4"/></svg>`;
  }

  /* ---------- Promociones ---------- */
  function renderPromos() {
    $('#promociones').hidden = !promotions.length;
    $('#navPromos').hidden = !promotions.length;
    const fmt = d => new Date(d + 'T12:00').toLocaleDateString('es', { day: 'numeric', month: 'long' });
    $('#promoGrid').innerHTML = promotions.map(p => `
      <article class="promo">
        <div class="promo-media">
          ${safeUrl(p.image) ? `<img src="${esc(p.image)}" alt="${esc(p.title)}">` : `<div class="promo-big">${esc(p.badge || '✦')}</div>`}
          ${p.badge && safeUrl(p.image) ? `<span class="promo-badge">${esc(p.badge)}</span>` : ''}
        </div>
        <div class="promo-body">
          <h3>${esc(p.title)}</h3>
          <p>${esc(p.description)}</p>
          <div class="promo-meta">
            ${p.code ? `<span class="promo-code" data-code="${esc(p.code)}" title="Copiar código">Código: ${esc(p.code)}</span>` : ''}
            ${p.endDate ? `<span class="promo-dates">Hasta el ${fmt(p.endDate)}</span>` : ''}
            ${p.categoryId && catName(p.categoryId) ? `<a href="#coleccion" class="promo-link" data-cat="${esc(p.categoryId)}">Ver ${esc(catName(p.categoryId))}</a>` : ''}
          </div>
        </div>
      </article>`).join('');
  }

  $('#promoGrid').addEventListener('click', e => {
    const code = e.target.closest('[data-code]');
    if (code) { navigator.clipboard?.writeText(code.dataset.code); toast('Código copiado: ' + code.dataset.code); }
    const link = e.target.closest('[data-cat]');
    if (link) { activeCat = link.dataset.cat; renderChips(); renderProducts(); }
  });

  /* ---------- Catálogo ---------- */
  function renderChips() {
    const used = categories.filter(c => products.some(p => p.categoryId === c.id));
    $('#chips').innerHTML = [{ id: 'all', name: 'Todo' }, ...used]
      .map(c => `<button class="chip${c.id === activeCat ? ' active' : ''}" data-id="${esc(c.id)}">${esc(c.name)}</button>`).join('');
  }
  $('#chips').addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    activeCat = b.dataset.id; renderChips(); renderProducts();
  });
  $('#search').addEventListener('input', renderProducts);

  function cardHtml(p) {
    const imgs = (p.images || []).filter(safeUrl);
    const sale = p.salePrice && p.salePrice < p.price;
    const pct = sale ? Math.round((1 - p.salePrice / p.price) * 100) : 0;
    return `
      <article class="card" data-id="${esc(p.id)}">
        <div class="card-media">
          ${imgs[0] ? `<img src="${esc(imgs[0])}" alt="${esc(p.name)}" loading="lazy">` : placeholder()}
          ${imgs[1] ? `<img class="img-2" src="${esc(imgs[1])}" alt="" loading="lazy">` : ''}
          <div class="card-tags">
            ${sale ? `<span class="tag tag-sale">-${pct}%</span>` : ''}
            ${p.available === false ? '<span class="tag tag-out">Agotado</span>' : ''}
          </div>
          ${p.available !== false ? '<button class="btn btn-dark card-quick" data-add>Agregar a mi bolsa</button>' : ''}
        </div>
        <div class="card-info">
          <p class="card-cat">${esc(catName(p.categoryId))}</p>
          <h3 class="card-name">${esc(p.name)}</h3>
          <div class="price">${priceHtml(p)}</div>
        </div>
      </article>`;
  }

  function renderProducts() {
    const q = $('#search').value.trim().toLowerCase();
    const list = products.filter(p =>
      (activeCat === 'all' || p.categoryId === activeCat) &&
      (!q || [p.name, p.description, p.material, catName(p.categoryId)].join(' ').toLowerCase().includes(q)));
    $('#productGrid').innerHTML = list.map(cardHtml).join('');
    $('#emptyMsg').hidden = list.length > 0;
    $('#emptyMsg').textContent = products.length ? 'No encontramos piezas con esa búsqueda.' : 'Muy pronto verás nuestras joyas aquí.';
  }

  function renderFeatured() {
    const list = products.filter(p => p.featured).slice(0, 8);
    $('#destacados-wrap').hidden = !list.length;
    $('#featuredGrid').innerHTML = list.map(cardHtml).join('');
  }

  document.addEventListener('click', e => {
    const card = e.target.closest('.card'); if (!card) return;
    const p = products.find(x => x.id === card.dataset.id); if (!p) return;
    if (e.target.closest('[data-add]')) { addToBag(p.id); return; }
    openProduct(p);
  });

  /* ---------- Detalle ---------- */
  let current = null;
  function openProduct(p) {
    current = p;
    const imgs = (p.images || []).filter(safeUrl);
    const show = i => {
      $('#pdMain').innerHTML = imgs[i] ? `<img src="${esc(imgs[i])}" alt="${esc(p.name)}">` : placeholder();
      [...$('#pdThumbs').children].forEach((b, j) => b.classList.toggle('active', i === j));
    };
    $('#pdThumbs').innerHTML = imgs.length > 1 ? imgs.map((u, i) => `<button data-i="${i}"><img src="${esc(u)}" alt=""></button>`).join('') : '';
    $('#pdThumbs').onclick = e => { const b = e.target.closest('button'); if (b) show(+b.dataset.i); };
    show(0);
    $('#pdCategory').textContent = catName(p.categoryId);
    $('#pdName').textContent = p.name;
    $('#pdPrice').innerHTML = priceHtml(p);
    $('#pdMaterial').textContent = p.material || '';
    $('#pdDesc').textContent = p.description || '';
    const out = p.available === false;
    $('#pdAdd').disabled = out;
    $('#pdAdd').textContent = out ? 'Agotado' : 'Agregar a mi bolsa';
    $('#pdAdd').style.opacity = out ? .5 : 1;
    const w = waLink(`${S.whatsappMessage || 'Hola, me interesa:'} ${p.name} (${money(finalPrice(p))})`);
    $('#pdWhats').hidden = !w; if (w) $('#pdWhats').href = w;
    $('#productModal').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  $('#pdAdd').addEventListener('click', () => { if (current) { addToBag(current.id); closeAll(); } });

  function closeAll() {
    $('#productModal').hidden = true; $('#bag').hidden = true; document.body.style.overflow = '';
  }
  document.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', closeAll));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(); });

  /* ---------- Bolsa ---------- */
  function saveBag() { localStorage.setItem('pavelia_bag', JSON.stringify(bag)); renderBag(); }
  function addToBag(id) {
    const item = bag.find(i => i.id === id);
    item ? item.qty++ : bag.push({ id, qty: 1 });
    saveBag(); toast('Agregado a tu bolsa ✦');
  }
  function renderBag() {
    bag = bag.filter(i => products.some(p => p.id === i.id));
    const count = bag.reduce((s, i) => s + i.qty, 0);
    $('#bagCount').textContent = count; $('#bagCount').hidden = !count;
    let total = 0;
    $('#bagItems').innerHTML = bag.length ? bag.map(i => {
      const p = products.find(x => x.id === i.id);
      total += finalPrice(p) * i.qty;
      const img = (p.images || []).filter(safeUrl)[0];
      return `<div class="bag-item" data-id="${esc(p.id)}">
        <div class="bag-thumb">${img ? `<img src="${esc(img)}" alt="">` : placeholder()}</div>
        <div><h4>${esc(p.name)}</h4><div class="price" style="justify-content:flex-start">${priceHtml(p)}</div>
          <div class="qty"><button data-q="-1">−</button><span>${i.qty}</span><button data-q="1">+</button></div></div>
        <button class="bag-remove" data-remove>Quitar</button></div>`;
    }).join('') : '<p class="bag-empty">Tu bolsa está vacía.</p>';
    $('#bagTotal').textContent = money(total);
    $('#checkout').disabled = !bag.length;
    $('#checkout').style.opacity = bag.length ? 1 : .5;
  }
  $('#bagItems').addEventListener('click', e => {
    const row = e.target.closest('.bag-item'); if (!row) return;
    const item = bag.find(i => i.id === row.dataset.id);
    const q = e.target.closest('[data-q]');
    if (q) { item.qty += +q.dataset.q; if (item.qty < 1) bag = bag.filter(i => i !== item); }
    if (e.target.closest('[data-remove]')) bag = bag.filter(i => i !== item);
    saveBag();
  });
  $('#bagBtn').addEventListener('click', () => { renderBag(); $('#bag').hidden = false; document.body.style.overflow = 'hidden'; });
  $('#checkout').addEventListener('click', () => {
    if (!bag.length) return;
    if (!waNumber()) { toast('Pronto podrás hacer pedidos por WhatsApp'); return; }
    let total = 0;
    const lines = bag.map(i => {
      const p = products.find(x => x.id === i.id);
      const sub = finalPrice(p) * i.qty; total += sub;
      return `• ${i.qty} x ${p.name} — ${money(sub)}`;
    });
    const msg = `Hola ${S.storeName || 'PAVELIA'}, quiero hacer este pedido:\n\n${lines.join('\n')}\n\nTotal: ${money(total)}`;
    window.open(waLink(msg), '_blank');
  });

  /* ---------- Menú móvil ---------- */
  $('#menuBtn').addEventListener('click', () => $('#nav').classList.toggle('open'));
  $('#nav').addEventListener('click', e => { if (e.target.tagName === 'A') $('#nav').classList.remove('open'); });

  load().catch(() => toast('No se pudo cargar la tienda. Recarga la página.'));
})();
