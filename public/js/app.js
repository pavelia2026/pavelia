/* PAVELIA — tienda pública */
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = u => (/^(https:\/\/|\/uploads\/)/i.test(u || '') ? u : '');

  let S = {};
  let products = [], categories = [], promotions = [];
  let activeCat = 'all';
  let custom = { enabled: false };
  let bag = JSON.parse(localStorage.getItem('pavelia_bag') || '[]');

  /* ---------- Ilustraciones de joyas (se usan mientras no haya fotos) ---------- */
  const ART = {
    ring: `<svg viewBox="0 0 200 200">
      <ellipse cx="100" cy="176" rx="58" ry="7" fill="url(#gShadow)"/>
      <circle cx="100" cy="118" r="48" fill="none" stroke="url(#gGold)" stroke-width="8"/>
      <circle cx="100" cy="118" r="52.5" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".8"/>
      <path d="M90 76l4-10M110 76l-4-10" stroke="url(#gGold)" stroke-width="3" stroke-linecap="round"/>
      <path d="M80 56h40l9 10-29 26-29-26z" fill="url(#gGem)" stroke="#aab4bb" stroke-width=".6"/>
      <path d="M71 66h58M80 56l10 10 10-10 10 10 10-10M90 66l10 26 10-26" fill="none" stroke="#9aa5ad" stroke-width=".5"/>
      <path d="M84 59l6 5" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    necklace: `<svg viewBox="0 0 200 200">
      <path d="M34 22C34 112 166 112 166 22" fill="none" stroke="url(#gGold)" stroke-width="2.4"/>
      <path d="M34 22C34 112 166 112 166 22" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1" stroke-dasharray="2 3"/>
      <path d="M100 89v12" stroke="url(#gGold)" stroke-width="2"/>
      <circle cx="100" cy="105" r="4" fill="none" stroke="url(#gGold)" stroke-width="2"/>
      <path d="M100 110c12 14 16 24 16 32a16 16 0 0 1-32 0c0-8 4-18 16-32z" fill="url(#gGem)" stroke="url(#gGold)" stroke-width="2.4"/>
      <path d="M93 132c0-4 2-8 5-11" stroke="#fff" stroke-width="1.8" stroke-linecap="round" fill="none"/>
      <ellipse cx="100" cy="178" rx="34" ry="5" fill="url(#gShadow)"/></svg>`,
    earrings: `<svg viewBox="0 0 200 200">
      ${[64, 136].map(x => `
      <circle cx="${x}" cy="46" r="8" fill="url(#gGold)"/>
      <path d="M${x} 54v14" stroke="url(#gGold)" stroke-width="2.2"/>
      <path d="M${x} 68c14 18 20 32 20 44a20 20 0 0 1-40 0c0-12 6-26 20-44z" fill="url(#gGem)" stroke="url(#gGold)" stroke-width="2.6"/>
      <path d="M${x - 9} 104c0-6 3-12 7-17" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none"/>
      <ellipse cx="${x}" cy="166" rx="24" ry="4" fill="url(#gShadow)"/>`).join('')}</svg>`,
    bracelet: `<svg viewBox="0 0 200 200">
      <ellipse cx="100" cy="170" rx="70" ry="8" fill="url(#gShadow)"/>
      <ellipse cx="100" cy="112" rx="66" ry="34" fill="none" stroke="url(#gGold)" stroke-width="9"/>
      <ellipse cx="100" cy="112" rx="70.5" ry="38" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".8"/>
      ${[[52, 136], [76, 144], [100, 146.5], [124, 144], [148, 136]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5.2" fill="url(#gGem)" stroke="#a9b3ba" stroke-width=".5"/>`).join('')}</svg>`,
  };
  function artKind(text) {
    const t = String(text || '').toLowerCase();
    if (/collar|cadena|dije|gargant/.test(t)) return 'necklace';
    if (/arete|pendiente|zarcillo|argolla|earring/.test(t)) return 'earrings';
    if (/pulsera|brazalete|esclava|tobillera/.test(t)) return 'bracelet';
    return 'ring';
  }
  const art = text => `<div class="art">${ART[artKind(text)]}</div>`;
  const productArt = p => art(`${catName(p.categoryId)} ${p.name}`);

  const money = n => {
    const v = Number(n) || 0;
    return `${S.currency || '$'}${v.toLocaleString('es', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
  };
  const onSale = p => p.salePrice && p.salePrice < p.price;
  const finalPrice = p => (onSale(p) ? p.salePrice : p.price);
  const catName = id => (categories.find(c => c.id === id) || {}).name || '';
  const priceHtml = p => onSale(p)
    ? `<span class="now sale">${money(p.salePrice)}</span><span class="old">${money(p.price)}</span>`
    : `<span class="now">${money(p.price)}</span>`;
  const imagesOf = p => (p.images || []).filter(safeUrl);

  const waNumber = () => String(S.whatsapp || '').replace(/\D/g, '');
  const waLink = text => waNumber() ? `https://wa.me/${waNumber()}?text=${encodeURIComponent(text)}` : '';

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(t._t); t._t = setTimeout(() => (t.hidden = true), 2400);
  }

  /* ---------- Carga ---------- */
  // Muestra al instante la última versión guardada y luego actualiza con la del servidor
  async function load() {
    let cached = null;
    try { cached = localStorage.getItem('pavelia_cache'); if (cached) apply(JSON.parse(cached)); } catch { cached = null; }
    try {
      const res = await fetch('/api/public');
      if (!res.ok) throw new Error();
      const text = await res.text();
      if (text !== cached) {
        apply(JSON.parse(text));
        try { localStorage.setItem('pavelia_cache', text); } catch { /* sin espacio */ }
      }
    } catch {
      if (!cached) toast('No se pudo cargar la tienda. Revisa tu conexión y recarga la página.');
    }
  }
  function apply(data) {
    S = data.settings; products = data.products; categories = data.categories; promotions = data.promotions;
    custom = data.custom || { enabled: false };
    window.PAVELIA = { settings: S, custom, ART, esc, toast, waLink, waNumber };
    renderSettings(); renderBespoke(); renderNav(); renderServices(); renderCategories(); renderPromos();
    renderTabs(); renderProducts(); renderFeatured(); renderBag(); observeReveal();
  }

  /* ---------- Textos y contacto ---------- */
  const ICON = {
    truck: '<svg viewBox="0 0 32 32"><path d="M3 9h16v13H3zM19 13h6l4 4v5h-10"/><circle cx="9" cy="23.5" r="2.5"/><circle cx="24" cy="23.5" r="2.5"/></svg>',
    gift: '<svg viewBox="0 0 32 32"><rect x="5" y="12" width="22" height="16"/><path d="M3 8h26v4H3zM16 8v20M16 8c-3-6-9-5-8-1 1 2 5 1 8 1zm0 0c3-6 9-5 8-1-1 2-5 1-8 1z"/></svg>',
    chat: '<svg viewBox="0 0 32 32"><path d="M5 6h22v15H13l-6 5v-5H5z"/><path d="M10 12h12M10 16h8"/></svg>',
    gem: '<svg viewBox="0 0 32 32"><path d="M9 5h14l5 7-12 15L4 12z"/><path d="M4 12h24M12 5l4 7 4-7M12 12l4 15 4-15"/></svg>',
  };
  function renderSettings() {
    document.title = `${S.storeName || 'PAVELIA'} · ${S.tagline || 'Joyería'}`;
    document.querySelectorAll('[data-setting]').forEach(el => { el.textContent = S[el.dataset.setting] || ''; });
    const ann = $('#announcement'); ann.textContent = S.announcement || ''; ann.hidden = !S.announcement;

    $('#heroKicker').textContent = S.heroKicker || '';
    $('#heroKicker').hidden = !S.heroKicker;
    $('#heroTitle').textContent = S.heroTitle || '';
    $('#heroSubtitle').textContent = S.heroSubtitle || '';
    $('#heroButton').textContent = S.heroButton || 'Descubrir';
    const hero = $('#inicio'), hm = $('#heroMedia');
    if (safeUrl(S.heroImage)) {
      hm.innerHTML = `<img src="${esc(S.heroImage)}" alt="" fetchpriority="high">`; hm.classList.add('has-img');
      hero.classList.add('on-image'); hero.classList.remove('dark-text');
    } else {
      hm.innerHTML = `<div class="hero-art">${ART.ring.replace('<svg ', '<svg aria-hidden="true" ')}</div>`; hm.classList.remove('has-img');
      hero.classList.remove('on-image'); hero.classList.add('dark-text');
    }

    $('#aboutTitle').textContent = S.aboutTitle || '';
    $('#aboutText').textContent = S.aboutText || '';
    $('#aboutMedia').innerHTML = safeUrl(S.aboutImage) ? `<img src="${esc(S.aboutImage)}" alt="${esc(S.aboutTitle)}">` : art('collar');
    $('#footerText').textContent = S.footerText || '';
    $('#year').textContent = new Date().getFullYear();

    const w = waLink(S.whatsappMessage || 'Hola');
    [$('#whatsFloat'), $('#contactWhats'), $('#headerWhats')].forEach(a => { a.hidden = !w; if (w) a.href = w; });

    const rows = [];
    if (waNumber()) rows.push(`<li><small>WhatsApp</small><a href="${esc(w)}" target="_blank" rel="noopener">${esc(S.whatsapp)}</a></li>`);
    if (S.phone) rows.push(`<li><small>Teléfono</small><a href="tel:${esc(S.phone.replace(/[^\d+]/g, ''))}">${esc(S.phone)}</a></li>`);
    if (S.email) rows.push(`<li><small>Correo</small><a href="mailto:${esc(S.email)}">${esc(S.email)}</a></li>`);
    if (S.address) rows.push(`<li><small>Boutique</small>${esc(S.address)}</li>`);
    if (S.hours) rows.push(`<li><small>Horario</small>${esc(S.hours)}</li>`);
    $('#contactList').innerHTML = rows.join('');
    $('#contactList').hidden = !rows.length;

    const help = [];
    if (waNumber()) help.push(`<li><a href="${esc(w)}" target="_blank" rel="noopener">WhatsApp ${esc(S.whatsapp)}</a></li>`);
    if (S.email) help.push(`<li><a href="mailto:${esc(S.email)}">${esc(S.email)}</a></li>`);
    if (S.hours) help.push(`<li>${esc(S.hours)}</li>`);
    help.push('<li><a href="#contacto">Contacto</a></li>');
    $('#footerHelp').innerHTML = help.join('');

    const soc = {
      instagram: '<path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4zM17.3 5.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zM12 3.6c2.7 0 3 0 4.1.1 2.7.1 4 1.4 4.1 4.1.1 1.1.1 1.4.1 4.1s0 3-.1 4.1c-.1 2.7-1.4 4-4.1 4.1-1.1.1-1.4.1-4.1.1s-3 0-4.1-.1c-2.7-.1-4-1.4-4.1-4.1C3.7 15 3.6 14.7 3.6 12s0-3 .1-4.1c.1-2.7 1.4-4 4.1-4.1 1.1-.1 1.4-.1 4.2-.1z"/>',
      facebook: '<path d="M14 8.5V6.8c0-.8.2-1.3 1.4-1.3H17V2.6c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v1.9H8v3.2h2.6V21H14v-9.3h2.6l.4-3.2z"/>',
      tiktok: '<path d="M16.6 5.8A4.3 4.3 0 0 1 15.5 3h-3.1v12.4a2.6 2.6 0 1 1-1.8-2.5V9.7a5.7 5.7 0 1 0 4.9 5.7V9.1a7.3 7.3 0 0 0 4.3 1.4V7.4a4.3 4.3 0 0 1-3.2-1.6z"/>',
    };
    const socLinks = Object.keys(soc).filter(k => S[k]);
    $('#socials').innerHTML = socLinks.length
      ? socLinks.map(k => `<a href="${esc(socialUrl(k, S[k]))}" target="_blank" rel="noopener" aria-label="${k}"><svg viewBox="0 0 24 24">${soc[k]}</svg></a>`).join('')
      : '<span>Pronto en redes sociales</span>';
  }
  function socialUrl(net, v) {
    v = String(v).trim();
    if (/^https?:\/\//.test(v)) return v;
    const h = v.replace(/^@/, '');
    return { instagram: `https://instagram.com/${h}`, facebook: `https://facebook.com/${h}`, tiktok: `https://www.tiktok.com/@${h}` }[net];
  }

  function services() {
    return [1, 2, 3, 4].map(i => ({ t: S[`service${i}Title`], d: S[`service${i}Text`], icon: ['truck', 'gift', 'chat', 'gem'][i - 1] })).filter(s => s.t);
  }
  function renderServices() {
    const list = services();
    $('#services').hidden = !list.length;
    $('#services').innerHTML = list.map(s => `<div class="service">${ICON[s.icon]}<div><b>${esc(s.t)}</b><span>${esc(s.d || '')}</span></div></div>`).join('');
    $('#services').style.setProperty('--n', list.length || 4);
    $('#pdPerks').innerHTML = list.map(s => `<li>${esc(s.t)}${s.d ? ` · ${esc(s.d)}` : ''}</li>`).join('');
  }

  /* ---------- Joyas a medida ---------- */
  function renderBespoke() {
    $('#a-medida').hidden = !custom.enabled;
    if (!custom.enabled) return;
    $('#customKicker').textContent = S.customKicker || '';
    $('#customTitle').textContent = S.customTitle || 'Crea una joya única';
    $('#customIntro').textContent = S.customIntro || '';
    $('#bespokeArt').innerHTML = `<div class="bespoke-sketch">${ART.ring}</div>`;
  }

  /* ---------- Menú ---------- */
  const usedCategories = () => categories.filter(c => products.some(p => p.categoryId === c.id));
  function renderNav() {
    const links = usedCategories().map(c => `<a href="#coleccion" data-cat="${esc(c.id)}">${esc(c.name)}</a>`);
    if (custom.enabled) links.push('<a href="#a-medida">A medida</a>');
    if (promotions.length) links.push('<a href="#promociones" class="nav-sale">Promociones</a>');
    links.push('<a href="#nosotros">La casa</a>', '<a href="#contacto">Contacto</a>');
    $('#nav').innerHTML = `<button class="icon-btn nav-close" aria-label="Cerrar menú"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button><a href="#coleccion" data-cat="all">Colección</a>` + links.join('');
    $('#footerCats').innerHTML = [`<li><a href="#coleccion" data-cat="all">Toda la colección</a></li>`]
      .concat(usedCategories().map(c => `<li><a href="#coleccion" data-cat="${esc(c.id)}">${esc(c.name)}</a></li>`)).join('');
  }
  // Cualquier enlace con data-cat filtra la colección
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-cat]'); if (!a) return;
    activeCat = a.dataset.cat; renderTabs(); renderProducts();
    $('#nav').classList.remove('open');
  });
  $('#menuBtn').addEventListener('click', e => { e.stopPropagation(); $('#nav').classList.toggle('open'); });
  document.addEventListener('click', e => {
    if (e.target.closest('.nav-close') || e.target.closest('#nav a') || (!e.target.closest('#nav') && !e.target.closest('#menuBtn'))) $('#nav').classList.remove('open');
  });
  $('#searchBtn').addEventListener('click', () => {
    $('#coleccion').scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => $('#search').focus({ preventScroll: true }), 500);
  });
  window.addEventListener('scroll', () => $('#header').classList.toggle('scrolled', scrollY > 40), { passive: true });

  /* ---------- Categorías ---------- */
  function renderCategories() {
    const list = usedCategories();
    $('#categorias-wrap').hidden = list.length < 2;
    $('#catGrid').innerHTML = list.map(c => {
      const img = safeUrl(c.image) || products.filter(p => p.categoryId === c.id).map(p => imagesOf(p)[0]).find(Boolean);
      return `<a class="cat reveal" href="#coleccion" data-cat="${esc(c.id)}">
        <div class="cat-media">${img ? `<img src="${esc(img)}" alt="${esc(c.name)}" loading="lazy">` : art(c.name)}</div>
        <span class="cat-name">${esc(c.name)}</span></a>`;
    }).join('');
  }

  /* ---------- Promociones ---------- */
  function renderPromos() {
    $('#promociones').hidden = !promotions.length;
    const fmt = d => new Date(d + 'T12:00').toLocaleDateString('es', { day: 'numeric', month: 'long' });
    $('#promociones').innerHTML = promotions.map(p => `
      <article class="promo reveal">
        <div class="promo-media">
          ${safeUrl(p.image) ? `<img src="${esc(p.image)}" alt="${esc(p.title)}" loading="lazy">` : `<div class="promo-big">${esc(p.badge || '✦')}</div>`}
        </div>
        <div class="promo-body">
          ${p.badge ? `<span class="promo-badge">${esc(p.badge)}</span>` : ''}
          <h3>${esc(p.title)}</h3>
          ${p.description ? `<p>${esc(p.description)}</p>` : ''}
          <div class="promo-meta">
            ${p.code ? `<button class="promo-code" data-code="${esc(p.code)}" title="Copiar código">Código ${esc(p.code)}</button>` : ''}
            ${p.categoryId && catName(p.categoryId) ? `<a href="#coleccion" class="link-cta" data-cat="${esc(p.categoryId)}">Ver ${esc(catName(p.categoryId))}</a>`
              : '<a href="#coleccion" class="link-cta" data-cat="all">Comprar ahora</a>'}
          </div>
          ${p.endDate ? `<span class="promo-dates">Válido hasta el ${fmt(p.endDate)}</span>` : ''}
        </div>
      </article>`).join('');
  }
  $('#promociones').addEventListener('click', e => {
    const code = e.target.closest('[data-code]');
    if (code) { navigator.clipboard?.writeText(code.dataset.code); toast('Código copiado: ' + code.dataset.code); }
  });

  /* ---------- Catálogo ---------- */
  function renderTabs() {
    $('#tabs').innerHTML = [{ id: 'all', name: 'Todo' }, ...usedCategories()]
      .map(c => `<button class="tab${c.id === activeCat ? ' active' : ''}" data-tab="${esc(c.id)}">${esc(c.name)}</button>`).join('');
    $('#collectionTitle').textContent = activeCat === 'all' ? 'Toda la colección' : catName(activeCat);
    document.querySelectorAll('#nav [data-cat]').forEach(a => a.classList.toggle('active', a.dataset.cat === activeCat && activeCat !== 'all'));
  }
  $('#tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    activeCat = b.dataset.tab; renderTabs(); renderProducts();
  });
  $('#search').addEventListener('input', renderProducts);
  $('#sort').addEventListener('change', renderProducts);

  function cardHtml(p) {
    const imgs = imagesOf(p);
    const out = p.available === false;
    const label = out ? '<span class="card-label">Agotado</span>'
      : onSale(p) ? `<span class="card-label sale">-${Math.round((1 - p.salePrice / p.price) * 100)}%</span>` : '';
    return `
      <article class="card reveal${out ? ' out' : ''}" data-id="${esc(p.id)}" tabindex="0" aria-label="${esc(p.name)}">
        <div class="card-media">
          ${imgs[0] ? `<img src="${esc(imgs[0])}" alt="${esc(p.name)}" loading="lazy" decoding="async">` : productArt(p)}
          ${imgs[1] ? `<img class="img-2" src="${esc(imgs[1])}" alt="" loading="lazy">` : ''}
          ${label}
          ${!out ? '<button class="card-quick" data-add>Agregar a mi bolsa</button>' : ''}
        </div>
        <div class="card-info">
          <h3 class="card-name">${esc(p.name)}</h3>
          ${p.material ? `<p class="card-mat">${esc(p.material)}</p>` : ''}
          <div class="price">${priceHtml(p)}</div>
        </div>
      </article>`;
  }

  function renderProducts() {
    const q = $('#search').value.trim().toLowerCase();
    const sort = $('#sort').value;
    const list = products.filter(p =>
      (activeCat === 'all' || p.categoryId === activeCat) &&
      (!q || [p.name, p.description, p.material, catName(p.categoryId)].join(' ').toLowerCase().includes(q)));
    const by = {
      featured: (a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0),
      new: (a, b) => String(b.createdAt).localeCompare(String(a.createdAt)),
      low: (a, b) => finalPrice(a) - finalPrice(b),
      high: (a, b) => finalPrice(b) - finalPrice(a),
    }[sort];
    list.sort((a, b) => ((a.available === false) - (b.available === false)) || by(a, b));
    $('#productGrid').innerHTML = list.map(cardHtml).join('');
    $('#resultCount').textContent = `${list.length} ${list.length === 1 ? 'pieza' : 'piezas'}`;
    $('#emptyMsg').hidden = list.length > 0;
    $('#emptyMsg').textContent = products.length ? 'No encontramos piezas con esa búsqueda.' : 'Muy pronto verás nuestras joyas aquí.';
    observeReveal();
  }

  function renderFeatured() {
    const list = products.filter(p => p.featured && p.available !== false).slice(0, 4);
    $('#destacados-wrap').hidden = !list.length;
    $('#featuredGrid').innerHTML = list.map(cardHtml).join('');
  }

  document.addEventListener('click', e => {
    const card = e.target.closest('.card'); if (!card) return;
    const p = products.find(x => x.id === card.dataset.id); if (!p) return;
    if (e.target.closest('[data-add]')) { addToBag(p.id); return; }
    openProduct(p);
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('card')) e.target.click();
  });

  /* ---------- Aparición suave ---------- */
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver(entries => entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -40px' })
    : null;
  function observeReveal() {
    document.querySelectorAll('.reveal:not(.in)').forEach(el => (io ? io.observe(el) : el.classList.add('in')));
  }

  /* ---------- Detalle ---------- */
  let current = null;
  function openProduct(p) {
    current = p;
    const imgs = imagesOf(p);
    const show = i => {
      $('#pdMain').innerHTML = imgs[i] ? `<img src="${esc(imgs[i])}" alt="${esc(p.name)}">` : productArt(p);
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
    $('#pdDesc').hidden = !p.description;
    const out = p.available === false;
    $('#pdAdd').disabled = out;
    $('#pdAdd').textContent = out ? 'Agotado' : 'Agregar a mi bolsa';
    $('#pdAdd').style.opacity = out ? .4 : 1;
    const w = waLink(`${S.whatsappMessage || 'Hola, me interesa:'} ${p.name} (${money(finalPrice(p))})`);
    $('#pdWhats').hidden = !w; if (w) $('#pdWhats').href = w;
    $('#productModal').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  $('#pdAdd').addEventListener('click', () => { if (current) { addToBag(current.id); closeAll(); } });

  function closeAll() { $('#productModal').hidden = true; $('#bag').hidden = true; document.body.style.overflow = ''; }
  document.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', closeAll));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(); });

  /* ---------- Bolsa ---------- */
  function saveBag() { localStorage.setItem('pavelia_bag', JSON.stringify(bag)); renderBag(); }
  function addToBag(id) {
    const item = bag.find(i => i.id === id);
    item ? item.qty++ : bag.push({ id, qty: 1 });
    saveBag(); toast('Agregado a tu bolsa');
  }
  function renderBag() {
    // Quita de la bolsa piezas que ya no existen o se agotaron
    bag = bag.filter(i => products.some(p => p.id === i.id && p.available !== false));
    const count = bag.reduce((s, i) => s + i.qty, 0);
    $('#bagCount').textContent = count; $('#bagCount').hidden = !count;
    let total = 0;
    $('#bagItems').innerHTML = bag.length ? bag.map(i => {
      const p = products.find(x => x.id === i.id);
      total += finalPrice(p) * i.qty;
      const img = imagesOf(p)[0];
      return `<div class="bag-item" data-id="${esc(p.id)}">
        <div class="bag-thumb">${img ? `<img src="${esc(img)}" alt="">` : productArt(p)}</div>
        <div><h4>${esc(p.name)}</h4><div class="price">${priceHtml(p)}</div>
          <div class="qty"><button data-q="-1" aria-label="Menos">−</button><span>${i.qty}</span><button data-q="1" aria-label="Más">+</button></div></div>
        <button class="bag-remove" data-remove>Quitar</button></div>`;
    }).join('') : '<p class="bag-empty">Tu bolsa está vacía.</p>';
    $('#bagTotal').textContent = money(total);
    $('#checkout').disabled = !bag.length;
    $('#checkout').style.opacity = bag.length ? 1 : .4;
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
    window.open(waLink(`Hola ${S.storeName || 'PAVELIA'}, quiero hacer este pedido:\n\n${lines.join('\n')}\n\nTotal: ${money(total)}`), '_blank');
  });

  load();
})();
