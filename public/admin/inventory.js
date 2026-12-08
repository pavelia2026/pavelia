/* PAVELIA — Taller e inventario (panel de administración) */
(() => {
  const P = window.PAV;
  if (!P) return;
  const { $, esc, api, toast } = P;
  let INV = null;

  /* ---------- Formatos ---------- */
  const nf = (n, d = 2) => (Number(n) || 0).toLocaleString('es', { maximumFractionDigits: d });
  const g = n => `${nf(n, 3)} g`;
  const money = n => P.money(n);
  const sym = () => esc(P.D.settings.currency || '$');
  const dt = iso => iso ? new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const dtt = iso => iso ? new Date(iso).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
  const METALS = [['oro', 'Oro'], ['plata', 'Plata'], ['platino', 'Platino'], ['paladio', 'Paladio'], ['otro', 'Otro metal']];
  const PURITIES = {
    oro: [[999, '24k · 999'], [916, '22k · 916'], [750, '18k · 750'], [585, '14k · 585'], [417, '10k · 417']],
    plata: [[999, 'Plata fina · 999'], [950, 'Plata 950'], [925, 'Plata ley 925']],
    platino: [[950, 'Platino 950'], [900, 'Platino 900']],
    paladio: [[950, 'Paladio 950'], [500, 'Paladio 500']],
    otro: [],
  };
  const COLORS = ['Amarillo', 'Blanco', 'Rosa', 'Verde', 'Natural'];
  const FORMS = ['Granalla', 'Lingote', 'Lámina', 'Hilo', 'Tubo', 'Cadena', 'Chatarra para fundir', 'Recuperado', 'Otro'];
  const STONES = ['Diamante', 'Zafiro', 'Rubí', 'Esmeralda', 'Circonia', 'Moissanita', 'Perla', 'Amatista', 'Topacio', 'Aguamarina', 'Turmalina', 'Ópalo', 'Cuarzo', 'Otra'];
  const CUTS = ['Brillante (redondo)', 'Princesa', 'Esmeralda', 'Oval', 'Pera', 'Marquesa', 'Cojín', 'Corazón', 'Baguette', 'Cabujón'];
  const PIECE_TYPES = ['Anillo', 'Argolla', 'Pulsera', 'Cadena', 'Collar', 'Dije', 'Aretes', 'Broquel', 'Esclava', 'Otro'];
  const STAGES = ['Fundición', 'Armado', 'Soldadura', 'Engaste', 'Pulido', 'Acabado', 'Grabado', 'Otro'];
  const REASONS = ['Conteo físico', 'Merma', 'Robo o pérdida', 'Error de registro', 'Devolución a proveedor', 'Otro'];
  const PSTATUS = { disponible: ['Disponible', 'on'], apartada: ['Apartada', 'gold'], vendida: ['Vendida', ''], consignacion: ['En consignación', 'gold'], reparacion: ['En reparación', 'gold'], baja: ['De baja', 'off'] };
  const MOVE = {
    compra: ['Compra', 'in'], recuperacion: ['Recuperado', 'in'], fundicion: ['Fundición (entra)', 'in'], devolucion: ['Devolución del taller', 'in'],
    salida_taller: ['Entrega a taller', 'out'], fundicion_salida: ['A fundición', 'out'], merma: ['Merma', 'loss'], ajuste: ['Ajuste', 'adj'],
    alta_joya: ['Alta de joya', 'in'], traslado: ['Cambio de ubicación', 'adj'], venta: ['Venta', 'out'],
  };
  const purityName = (metal, p) => {
    if (!p) return '';
    const m = Math.round(p * 1000);
    if (metal === 'oro') return `${Math.round(p * 24)}k · ${m}`;
    return String(m);
  };
  const lotLine = l => l.kind === 'metal' ? `${cap(l.metal)} ${purityName(l.metal, l.purity)}` : l.kind === 'piedra' ? [l.stone && l.stone.type, l.stone && l.stone.cut].filter(Boolean).join(' · ') || 'Piedra' : 'Insumo';
  const unitName = u => ({ g: 'g', pz: 'pz', ct: 'ct', cm: 'cm', m: 'm' }[u] || u);
  const qtyTxt = (q, u) => u === 'g' ? g(q) : `${nf(q, 3)} ${unitName(u)}`;
  const uCost = l => l.qtyIn > 0 ? l.cost / l.qtyIn : 0;
  const price = m => (INV.settings.prices || {})[m] || 0;
  const marketOf = l => l.kind === 'metal' ? l.qty * l.purity * price(l.metal) : 0;
  const thumb = (photos, icon) => `<div class="thumb" style="${photos && photos[0] ? `background-image:url('${esc(photos[0])}')` : ''}">${photos && photos[0] ? '' : icon}</div>`;
  const lot = id => INV.lots.find(l => l.id === id);
  const monthKey = iso => (iso || '').slice(0, 7);
  const thisMonth = () => P.today().slice(0, 7);

  /* ---------- Datos ---------- */
  async function load(force) {
    if (!INV || force) { const r = await api('/api/admin/inv'); INV = r.inv; }
    badge();
    return INV;
  }
  async function act(method, path, body) {
    const r = await api('/api/admin/inv' + path, { method, body });
    INV = r.inv; badge();
    return r;
  }
  function badge() {
    const n = INV ? INV.orders.filter(o => o.status === 'abierta').length : 0;
    const b = $('#ordBadge'); if (b) { b.hidden = !n; b.textContent = n; }
  }
  const refresh = () => P.go(P.view);

  /* ---------- Ventanas (hojas) ---------- */
  function sheet({ title, sub = '', html, wide, actions = [], onMount }) {
    const el = document.createElement('div');
    el.className = 'sheet';
    el.innerHTML = `<div class="sheet-bg"></div>
      <div class="sheet-card ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
        <header class="sheet-head"><div><h2>${esc(title)}</h2>${sub ? `<small>${sub}</small>` : ''}</div><button type="button" class="x" data-close aria-label="Cerrar">×</button></header>
        <div class="sheet-body">${html}</div>
        ${actions.length ? `<footer class="sheet-foot">${actions.map((a, i) => a === '|' ? '<span class="spacer"></span>' : `<button type="button" class="btn ${a.cls || 'btn-ghost'}" data-a="${i}">${a.label}</button>`).join('')}</footer>` : ''}
      </div>`;
    $('#sheets').appendChild(el);
    document.body.classList.add('noscroll');
    const body = el.querySelector('.sheet-body');
    const s = {
      el, body, q: sel => body.querySelector(sel), qa: sel => [...body.querySelectorAll(sel)],
      close() { el.remove(); if (!$('#sheets').children.length) document.body.classList.remove('noscroll'); },
      val(name) { const f = body.querySelector(`[name="${name}"]`); if (!f) return ''; return f.type === 'checkbox' ? f.checked : f.value.trim(); },
    };
    el.querySelector('.sheet-bg').onclick = s.close;
    el.querySelector('[data-close]').onclick = s.close;
    actions.forEach((a, i) => {
      if (a === '|') return;
      el.querySelector(`[data-a="${i}"]`).onclick = async ev => {
        const b = ev.currentTarget; b.disabled = true;
        try { await a.onClick(s); } catch (err) { toast(err.message, true); }
        b.disabled = false;
      };
    });
    if (onMount) onMount(s);
    setTimeout(() => body.querySelector('input:not([type=hidden]):not([type=checkbox]):not([readonly]), select')?.focus({ preventScroll: true }), 60);
    return s;
  }
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || document.querySelector('.cam')) return;
    const top = $('#sheets').lastElementChild; if (top) top.querySelector('[data-close]').click();
  });

  // Piezas de formulario
  const F = {
    text: (name, label, v = '', o = {}) => `<label class="field"><span>${label}${o.req ? ' *' : ''}</span><input type="text" name="${name}" value="${esc(v)}" placeholder="${esc(o.ph || '')}" ${o.list ? `list="${o.list}"` : ''}>${o.hint ? `<small>${o.hint}</small>` : ''}</label>`,
    num: (name, label, v = '', o = {}) => `<label class="field"><span>${label}${o.req ? ' *' : ''}</span><div class="unit-in"><input type="number" inputmode="decimal" step="${o.step || 'any'}" min="0" name="${name}" value="${v === null || v === undefined ? '' : esc(v)}" placeholder="${esc(o.ph || '')}">${o.unit ? `<em>${o.unit}</em>` : ''}</div>${o.hint ? `<small>${o.hint}</small>` : ''}</label>`,
    money: (name, label, v = '', o = {}) => `<label class="field"><span>${label}${o.req ? ' *' : ''}</span><div class="money"><em>${sym()}</em><input type="number" inputmode="decimal" step="0.01" min="0" name="${name}" value="${v === null || v === undefined ? '' : esc(v)}" placeholder="${esc(o.ph || '0')}"></div>${o.hint ? `<small>${o.hint}</small>` : ''}</label>`,
    date: (name, label, v = '') => `<label class="field"><span>${label}</span><input type="date" name="${name}" value="${esc(v)}"></label>`,
    area: (name, label, v = '', ph = '') => `<label class="field"><span>${label}</span><textarea name="${name}" placeholder="${esc(ph)}">${esc(v)}</textarea></label>`,
    select: (name, label, opts, v = '', o = {}) => `<label class="field"><span>${label}${o.req ? ' *' : ''}</span><select name="${name}">${opts.map(([val, lab]) => `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>${o.hint ? `<small>${o.hint}</small>` : ''}</label>`,
    photos: (label = 'Fotos', hint = 'Toma la foto con buena luz sobre un fondo liso. La cámara te avisa si sale borrosa u oscura.') => `<div class="field"><span>${label}</span><div class="images" data-images="photos" data-multi="true"></div><small>${hint}</small></div>`,
    row: (...cols) => `<div class="row">${cols.join('')}</div>`,
    row3: (...cols) => `<div class="row row3">${cols.join('')}</div>`,
  };
  const datalist = (id, items) => `<datalist id="${id}">${[...new Set(items.filter(Boolean))].map(v => `<option value="${esc(v)}">`).join('')}</datalist>`;
  const locOpts = (v = '') => [['', '— Sin ubicación —'], ...INV.settings.locations.map(l => [l, l]), ...(v && !INV.settings.locations.includes(v) ? [[v, v]] : [])];
  const suppliers = () => INV.lots.map(l => l.supplier);
  const people = () => [...INV.settings.people, ...INV.orders.map(o => o.artisan)];
  const num = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };

  // Selector de lote + cantidad (varias líneas)
  function lotOptions(filter, selected = '') {
    const groups = [['metal', 'Metales'], ['piedra', 'Piedras'], ['insumo', 'Insumos']];
    return `<option value="">Elige el lote…</option>` + groups.map(([k, label]) => {
      const list = INV.lots.filter(l => l.kind === k && (l.qty > 0.0005 || l.id === selected) && (!filter || filter(l)));
      return list.length ? `<optgroup label="${label}">${list.map(l => `<option value="${l.id}" ${l.id === selected ? 'selected' : ''}>${esc(l.code)} · ${esc(l.name)}${l.kind === 'metal' ? ' ' + purityName(l.metal, l.purity) : ''} — disp. ${esc(qtyTxt(l.qty, l.unit))}</option>`).join('')}</optgroup>` : '';
    }).join('');
  }
  function lines(root, { filter, addLabel = '+ Agregar material', stage } = {}) {
    const box = root.querySelector('.lines');
    const add = () => {
      const row = document.createElement('div');
      row.className = 'line';
      row.innerHTML = `<select data-lot>${lotOptions(filter)}</select>
        <div class="unit-in"><input type="number" inputmode="decimal" step="any" min="0" data-qty placeholder="Cantidad"><em data-u>—</em></div>
        <button type="button" class="x" data-rm aria-label="Quitar">×</button><small class="line-info" data-info></small>`;
      box.appendChild(row);
      const sel = row.querySelector('[data-lot]');
      const upd = () => {
        const l = lot(sel.value);
        row.querySelector('[data-u]').textContent = l ? unitName(l.unit) : '—';
        const q = num(row.querySelector('[data-qty]').value);
        row.querySelector('[data-info]').innerHTML = l ? `Disponible ${qtyTxt(l.qty, l.unit)}${l.kind === 'metal' && q ? ` · fino ${g(q * l.purity)}` : ''}${q ? ` · costo ${money(q * uCost(l))}` : ''}${q > l.qty + 0.0005 ? ' · <b class="bad">más de lo disponible</b>' : ''}` : '';
        root.dispatchEvent(new Event('lines'));
      };
      sel.onchange = upd; row.querySelector('[data-qty]').oninput = upd;
      row.querySelector('[data-rm]').onclick = () => { row.remove(); root.dispatchEvent(new Event('lines')); };
    };
    root.querySelector('[data-addline]').onclick = add;
    root.querySelector('[data-addline]').textContent = addLabel;
    add();
    return () => [...box.querySelectorAll('.line')].map(r => ({ lotId: r.querySelector('[data-lot]').value, qty: num(r.querySelector('[data-qty]').value), stage })).filter(x => x.lotId && x.qty > 0);
  }
  const linesHtml = `<div class="lines"></div><button type="button" class="btn btn-ghost btn-sm" data-addline></button>`;

  /* ---------- Quién registra ---------- */
  const me = () => localStorage.getItem('pav_user') || '';
  function whoChip() {
    const b = document.createElement('button');
    b.className = 'who'; b.type = 'button';
    b.innerHTML = `<span>◎</span> ${esc(me() || '¿Quién eres?')}`;
    b.onclick = askWho;
    $('#topActions').prepend(b);
  }
  function askWho() {
    sheet({
      title: '¿Quién está registrando?', sub: 'Cada movimiento queda firmado con este nombre.',
      html: `<div class="form">${F.text('who', 'Tu nombre', me(), { list: 'dlPeople', ph: 'Ej: Ana' })}${datalist('dlPeople', people())}
        ${INV.settings.people.length ? `<div class="chips">${INV.settings.people.map(p => `<button type="button" class="chip" data-p="${esc(p)}">${esc(p)}</button>`).join('')}</div>` : ''}</div>`,
      actions: ['|', { label: 'Guardar', cls: 'btn-primary', onClick: s => { localStorage.setItem('pav_user', s.val('who')); s.close(); refresh(); } }],
      onMount: s => s.qa('[data-p]').forEach(c => (c.onclick = () => { s.q('[name=who]').value = c.dataset.p; })),
    });
  }

  /* ---------- Vistas ---------- */
  function view(name, title, render) {
    P.register(name, title, async () => {
      $('#content').innerHTML = '<div class="loading">Cargando inventario…</div>';
      try { await load(); } catch (err) { $('#content').innerHTML = `<div class="empty-state"><h3>No se pudo cargar el inventario</h3><p>${esc(err.message)}</p></div>`; return; }
      if (P.view !== name) return;
      whoChip();
      render();
    });
  }

  /* ===== Resumen del taller ===== */
  view('inv-home', 'Resumen del taller', () => {
    const lots = INV.lots.filter(l => l.qty > 0.0005);
    const fine = {}; const groups = {};
    lots.filter(l => l.kind === 'metal').forEach(l => {
      fine[l.metal] = (fine[l.metal] || 0) + l.qty * l.purity;
      const k = `${l.metal}|${l.purity}`; groups[k] = groups[k] || { metal: l.metal, purity: l.purity, qty: 0 }; groups[k].qty += l.qty;
    });
    const costLots = lots.reduce((s, l) => s + l.qty * uCost(l), 0);
    const stock = INV.pieces.filter(p => !['vendida', 'baja'].includes(p.status));
    const costPieces = stock.reduce((s, p) => s + (p.cost || 0), 0);
    const salePieces = stock.reduce((s, p) => s + (p.price || 0), 0);
    const market = lots.reduce((s, l) => s + marketOf(l), 0);
    const open = INV.orders.filter(o => o.status === 'abierta');
    const m = thisMonth();
    const lossMoves = INV.moves.filter(x => x.type === 'merma' && monthKey(x.at) === m);
    const lossW = -lossMoves.reduce((s, x) => s + x.qty, 0), lossCost = -lossMoves.reduce((s, x) => s + (x.cost || 0), 0);
    const doneMonth = INV.orders.filter(o => o.status === 'terminada' && monthKey(o.finishedAt) === m && o.result && o.result.issuedW);
    const issuedMonth = doneMonth.reduce((s, o) => s + o.result.issuedW, 0);
    const lossPctMonth = issuedMonth ? doneMonth.reduce((s, o) => s + o.result.lossW, 0) / issuedMonth * 100 : 0;
    const alertPct = INV.settings.lossAlert;
    const alerts = [];
    if (!Object.values(INV.settings.prices).some(Boolean)) alerts.push(['Pon el precio del metal por gramo para ver el valor de tu inventario.', 'inv-settings', 'Poner precios']);
    INV.lots.filter(l => l.minStock > 0 && l.qty < l.minStock).forEach(l => alerts.push([`Stock bajo: ${l.code} ${l.name} — quedan ${qtyTxt(l.qty, l.unit)} (mínimo ${qtyTxt(l.minStock, l.unit)})`, null, null, () => lotDetail(l)]));
    open.filter(o => o.due && o.due < P.today()).forEach(o => alerts.push([`Orden atrasada: ${o.code} ${o.name} (entrega ${P.fmtDate(o.due)})`, null, null, () => orderDetail(o)]));
    INV.orders.filter(o => o.status === 'terminada' && o.result && o.result.lossPct > (o.expectedLoss ?? alertPct) && Date.now() - new Date(o.finishedAt) < 30 * 864e5)
      .forEach(o => alerts.push([`Merma alta en ${o.code} ${o.name}: ${nf(o.result.lossPct)}% (${g(o.result.lossW)})${o.artisan ? ' · ' + o.artisan : ''}`, null, null, () => orderDetail(o)]));
    const art = {};
    INV.orders.filter(o => o.status === 'terminada' && o.result && o.result.issuedW).forEach(o => {
      const k = o.artisan || 'Sin asignar'; art[k] = art[k] || { n: 0, w: 0, loss: 0 };
      art[k].n++; art[k].w += o.result.issuedW; art[k].loss += o.result.lossW;
    });
    $('#content').innerHTML = `
      ${alerts.map((a, i) => `<div class="alert"><p>${a[1] === null ? '⚠ ' : ''}${esc(a[0])}</p>${a[1] ? `<button class="btn btn-primary" data-go="${a[1]}">${a[2]}</button>` : a[3] ? `<button class="btn btn-ghost" data-alert="${i}">Ver</button>` : ''}</div>`).join('')}
      <div class="kpis">
        ${['oro', 'plata', 'platino'].filter(k => fine[k] || k === 'oro').map(k => `<div class="kpi"><span>${cap(k)} fino en inventario</span><b>${g(fine[k] || 0)}</b><small>${price(k) ? 'Valor hoy ' + money((fine[k] || 0) * price(k)) : 'Sin precio del metal'}</small></div>`).join('')}
        <div class="kpi"><span>Inventario a costo</span><b>${money(costLots + costPieces)}</b><small>Materia prima ${money(costLots)} · joyas ${money(costPieces)}</small></div>
        <div class="kpi"><span>Joyas en stock</span><b>${stock.length}</b><small>Valor de venta ${money(salePieces)}</small></div>
        <div class="kpi ${open.length ? 'click' : ''}" data-go="inv-orders"><span>Órdenes en taller</span><b>${open.length}</b><small>${open.filter(o => o.due && o.due < P.today()).length} atrasadas</small></div>
        <div class="kpi ${lossPctMonth > alertPct ? 'warn' : ''}"><span>Merma del mes</span><b>${g(lossW)}</b><small>${doneMonth.length ? nf(lossPctMonth) + '% en ' + doneMonth.length + ' órdenes · ' : ''}${money(lossCost)}</small></div>
      </div>
      <div class="panel">
        <h3>Acciones rápidas</h3>
        <div class="quick">
          <button data-q="buy"><i>⬡</i><div>Registrar compra<small>Oro, plata, piedras, insumos</small></div></button>
          <button data-q="order"><i>⚒</i><div>Nueva orden de taller<small>Entregar material para fabricar</small></div></button>
          <button data-q="melt"><i>♨</i><div>Fundición o aleación<small>Convierte metales en otro lote</small></div></button>
          <button data-q="count"><i>☑</i><div>Conteo físico<small>Cuenta sin ver lo esperado</small></div></button>
          <button data-q="piece"><i>◆</i><div>Alta de joya terminada<small>Joyas compradas hechas</small></div></button>
        </div>
      </div>
      <div class="cols2">
        <div class="panel"><h3>Metal disponible por pureza</h3>
          ${Object.values(groups).length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Metal</th><th class="r">Peso</th><th class="r">Fino</th><th class="r">Valor hoy</th></tr></thead><tbody>
            ${Object.values(groups).sort((a, b) => b.qty - a.qty).map(x => `<tr><td>${cap(x.metal)} ${purityName(x.metal, x.purity)}</td><td class="r">${g(x.qty)}</td><td class="r">${g(x.qty * x.purity)}</td><td class="r">${price(x.metal) ? money(x.qty * x.purity * price(x.metal)) : '—'}</td></tr>`).join('')}
            </tbody></table></div>${market ? `<p class="hint" style="margin-top:8px">Valor del metal a precio de hoy: <b>${money(market)}</b></p>` : ''}` : '<p class="hint">Aún no hay metal registrado.</p>'}
        </div>
        <div class="panel"><h3>Merma por artesano</h3>
          ${Object.keys(art).length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Artesano</th><th class="r">Órdenes</th><th class="r">Metal</th><th class="r">Merma</th></tr></thead><tbody>
            ${Object.entries(art).map(([k, a]) => { const pct = a.w ? a.loss / a.w * 100 : 0; return `<tr><td>${esc(k)}</td><td class="r">${a.n}</td><td class="r">${g(a.w)}</td><td class="r ${pct > alertPct ? 'bad' : ''}">${nf(pct)}% · ${g(a.loss)}</td></tr>`; }).join('')}
            </tbody></table></div>` : '<p class="hint">Aparece cuando termines órdenes de taller.</p>'}
        </div>
      </div>
      <div class="panel"><h3>Últimos movimientos</h3>${movesTable(INV.moves.slice(0, 8))}
        <button class="btn btn-ghost btn-sm" data-go="inv-moves" style="margin-top:12px">Ver todos los movimientos</button></div>`;
    $('#content').querySelectorAll('[data-alert]').forEach(b => (b.onclick = () => alerts[+b.dataset.alert][3]()));
    $('#content').querySelectorAll('[data-q]').forEach(b => (b.onclick = () => ({ buy: () => editLot(), order: () => newOrder(), melt: melt, count: count, piece: () => editPiece() })[b.dataset.q]()));
    bindMoveRows();
  });

  /* ===== Materia prima ===== */
  let lotF = { kind: '', q: '', empty: false };
  view('inv-lots', 'Materia prima', () => {
    P.topButton('Conteo', count, 'btn-ghost', '☑');
    P.topButton('Fundición', melt, 'btn-ghost', '♨');
    P.topButton('Registrar compra', () => editLot());
    const q = lotF.q.toLowerCase();
    const list = INV.lots.filter(l => (!lotF.kind || l.kind === lotF.kind) && (lotF.empty || l.qty > 0.0005) &&
      (!q || [l.code, l.name, l.supplier, l.invoice, l.location, l.stone && l.stone.type].join(' ').toLowerCase().includes(q)));
    $('#content').innerHTML = `
      <div class="seg">${[['', 'Todo'], ['metal', 'Metales'], ['piedra', 'Piedras'], ['insumo', 'Insumos']].map(([k, l]) => `<button class="${lotF.kind === k ? 'on' : ''}" data-k="${k}">${l} <small>${INV.lots.filter(x => (!k || x.kind === k) && x.qty > 0.0005).length}</small></button>`).join('')}</div>
      <div class="list-tools">
        <input type="search" id="lq" placeholder="Buscar por código, proveedor, factura…" value="${esc(lotF.q)}">
        <label class="switch"><input type="checkbox" id="le" ${lotF.empty ? 'checked' : ''}><span class="track"></span><span>Mostrar agotados</span></label>
      </div>
      ${list.length ? `<div class="items">${list.map(l => {
        const pct = l.qtyIn ? Math.max(0, Math.min(100, l.qty / l.qtyIn * 100)) : 0;
        return `<div class="item" data-id="${l.id}">
          ${thumb(l.photos, l.kind === 'metal' ? '⬡' : l.kind === 'piedra' ? '◇' : '▣')}
          <div><div class="item-title"><span class="code">${esc(l.code)}</span> ${esc(l.name)}</div>
            <div class="item-sub"><span>${esc(lotLine(l))}</span>${l.supplier ? `<span>${esc(l.supplier)}</span>` : ''}<span>${dt(l.date)}</span>${l.location ? `<span class="pill">${esc(l.location)}</span>` : ''}
              ${l.origin !== 'compra' ? `<span class="pill gold">${l.origin === 'fundicion' ? 'Fundición' : 'Recuperado'}</span>` : ''}
              ${l.minStock > 0 && l.qty < l.minStock ? '<span class="pill off">Stock bajo</span>' : ''}${l.qty <= 0.0005 ? '<span class="pill">Agotado</span>' : ''}</div>
            <div class="bar"><i style="width:${pct}%"></i></div></div>
          <div class="item-qty"><b>${qtyTxt(l.qty, l.unit)}</b><small>de ${qtyTxt(l.qtyIn, l.unit)}</small></div>
        </div>`;
      }).join('')}</div>` : `<div class="empty-state"><h3>${INV.lots.length ? 'Nada con ese filtro' : 'Aún no hay materia prima'}</h3><p>Registra cada compra de oro, plata, piedras o insumos. Cada compra queda como un lote con su código, peso, pureza, costo, proveedor y fotos.</p><button class="btn btn-gold" id="firstLot">+ Registrar compra</button></div>`}`;
    $('#content').querySelectorAll('.seg button').forEach(b => (b.onclick = () => { lotF.kind = b.dataset.k; refresh(); }));
    $('#lq').oninput = e => { lotF.q = e.target.value; const pos = e.target.selectionStart; refresh(); setTimeout(() => { const i = $('#lq'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }, 30); };
    $('#le').onchange = e => { lotF.empty = e.target.checked; refresh(); };
    $('#firstLot')?.addEventListener('click', () => editLot());
    $('#content').querySelectorAll('.item').forEach(r => (r.onclick = () => lotDetail(lot(r.dataset.id))));
  });

  function editLot(l) {
    const editing = !!l;
    const used = editing && (l.qty !== l.qtyIn || INV.moves.filter(m => m.lotId === l.id).length > 1);
    let kind = l ? l.kind : 'metal';
    const st = (l && l.stone) || {};
    const s = sheet({
      title: editing ? `Editar ${l.code}` : 'Registrar compra de materia prima', wide: true,
      sub: editing ? esc(l.name) : 'Cada compra queda como un lote con código propio para seguirlo hasta la joya terminada.',
      html: `<div class="form">
        ${editing ? '' : `<div class="seg big">${[['metal', '⬡ Metal'], ['piedra', '◇ Piedras'], ['insumo', '▣ Insumo']].map(([k, t]) => `<button type="button" data-kind="${k}" class="${k === kind ? 'on' : ''}">${t}</button>`).join('')}</div>`}
        <div data-for="metal">
          ${F.row3(F.select('metal', 'Metal', METALS, l ? l.metal : 'oro'), F.select('purity', 'Pureza / kilataje', [], ''), F.select('color', 'Color', [['', '—'], ...COLORS.map(c => [c.toLowerCase(), c])], l ? l.color : ''))}
          <div class="row row3" data-custom-purity hidden>${F.num('purityCustom', 'Pureza (milésimas)', l && l.purity ? Math.round(l.purity * 1000) : '', { ph: 'Ej: 750', hint: '1000 = puro. 18k = 750, 14k = 585, plata ley = 925.' })}</div>
          ${F.row(F.select('form', 'Presentación', [['', '—'], ...FORMS.map(f => [f, f])], l ? l.form : ''), F.num('qty', 'Peso', l ? l.qtyIn : '', { unit: 'g', req: true, step: '0.001', hint: used ? 'Ya tiene movimientos: para corregir la cantidad usa Ajustar.' : 'Pesa en la báscula y anota con todos los decimales.' }))}
        </div>
        <div data-for="piedra">
          ${F.row3(F.text('stoneType', 'Tipo de piedra', st.type, { list: 'dlStones', req: true }), F.text('cut', 'Corte / forma', st.cut, { list: 'dlCuts' }), F.text('size', 'Medida', st.size, { ph: 'Ej: 2 mm, 6×4 mm' }))}
          ${F.row3(F.text('stoneColor', 'Color', st.color, { ph: 'Ej: D, azul, rosa' }), F.text('clarity', 'Pureza / claridad', st.clarity, { ph: 'Ej: VS1, SI2' }), F.text('cert', 'Certificado', st.cert, { ph: 'Ej: GIA 123456' }))}
          ${F.row3(F.select('unitStone', 'Se cuenta por', [['pz', 'Piezas'], ['ct', 'Quilates']], l ? l.unit : 'pz'), F.num('qtyStone', 'Cantidad', l ? l.qtyIn : '', { req: true, step: '0.001' }), `<div data-ct>${F.num('ct', 'Quilates totales', l ? l.ct : '', { unit: 'ct', step: '0.001', hint: 'Peso total del lote en quilates (1 ct = 0.2 g).' })}</div>`)}
          ${datalist('dlStones', STONES)}${datalist('dlCuts', CUTS)}
        </div>
        <div data-for="insumo">
          ${F.row3(F.text('nameInsumo', 'Nombre', l && l.kind === 'insumo' ? l.name : '', { req: true, ph: 'Ej: Broche langosta, liga para oro' }), F.select('unitInsumo', 'Unidad', [['pz', 'Piezas'], ['g', 'Gramos'], ['cm', 'Centímetros'], ['m', 'Metros']], l ? l.unit : 'pz'), F.num('qtyInsumo', 'Cantidad', l ? l.qtyIn : '', { req: true, step: '0.001' }))}
        </div>
        <div data-hide-insumo>${F.text('name', 'Nombre del lote', l && l.kind !== 'insumo' ? l.name : '', { ph: 'Se llena solo si lo dejas vacío' })}</div>
        <h3 class="group-title">Compra</h3>
        ${F.row3(F.money('cost', 'Costo total', l ? l.cost : '', { hint: used ? 'Ya tiene movimientos: el costo no se puede cambiar.' : '' }), F.money('unitCost', 'o costo por unidad', '', { hint: 'Si lo llenas, calculo el total.' }), F.date('date', 'Fecha de compra', l ? l.date : P.today()))}
        ${F.row3(F.text('supplier', 'Proveedor', l ? l.supplier : '', { list: 'dlSup' }), F.text('invoice', 'Factura / nota', l ? l.invoice : ''), F.select('location', 'Ubicación', locOpts(l && l.location), l ? l.location : (INV.settings.locations[0] || '')))}
        ${datalist('dlSup', suppliers())}
        ${F.row(F.num('minStock', 'Stock mínimo (alerta)', l && l.minStock ? l.minStock : '', { hint: 'Te avisa cuando quede menos. Opcional.' }), '<div class="calc" data-calc></div>')}
        ${F.photos('Fotos del material', 'Foto del material, la báscula con el peso y la factura. La cámara revisa que salga nítida.')}
        ${F.area('notes', 'Notas', l ? l.notes : '', 'Ej: lingote con sello del refinador, certificado en carpeta 3…')}
      </div>`,
      actions: [...(editing && !used ? [{ label: 'Eliminar', cls: 'btn-danger-ghost', onClick: async s => { if (!confirm(`¿Eliminar el lote ${l.code}?`)) return; await act('DELETE', `/lots/${l.id}`); s.close(); toast('Lote eliminado'); refresh(); } }] : []), '|',
        { label: 'Cancelar', onClick: s => s.close() },
        { label: editing ? 'Guardar' : 'Registrar compra', cls: 'btn-gold', onClick: async s => {
          const pick = s.val('purity');
          const body = {
            kind, name: kind === 'insumo' ? s.val('nameInsumo') : s.val('name'), metal: s.val('metal'), color: s.val('color'), form: s.val('form'),
            purity: pick === 'custom' ? num(s.val('purityCustom')) : num(pick),
            stoneType: s.val('stoneType'), cut: s.val('cut'), size: s.val('size'), stoneColor: s.val('stoneColor'), clarity: s.val('clarity'), cert: s.val('cert'),
            unit: kind === 'piedra' ? s.val('unitStone') : kind === 'insumo' ? s.val('unitInsumo') : 'g',
            qty: num(kind === 'metal' ? s.val('qty') : kind === 'piedra' ? s.val('qtyStone') : s.val('qtyInsumo')),
            ct: num(s.val('ct')), cost: s.val('unitCost') ? undefined : s.val('cost'), unitCost: num(s.val('unitCost')),
            date: s.val('date'), supplier: s.val('supplier'), invoice: s.val('invoice'), location: s.val('location'),
            minStock: s.val('minStock') || 0, notes: s.val('notes'), photos: getPhotos('photos'),
          };
          if (kind === 'piedra' && !body.stoneType) throw new Error('Indica el tipo de piedra');
          if (!(body.qty > 0)) throw new Error(kind === 'metal' ? 'Indica el peso en gramos' : 'Indica la cantidad');
          if (editing && used) { delete body.qty; delete body.cost; delete body.ct; }
          const r = await act(editing ? 'PUT' : 'POST', editing ? `/lots/${l.id}` : '/lots', body);
          s.close(); toast(editing ? 'Lote actualizado ✓' : `Compra registrada: ${r.result.code} ✓`); refresh();
          if (!editing && confirm(`Lote ${r.result.code} creado. ¿Imprimir su etiqueta con código de barras?`)) printLabels([labelOfLot(r.result)]);
        } }],
    });
    const getPhotos = P.mountImages(s.body, { photos: l ? l.photos : [] });
    const setKind = k => {
      kind = k;
      s.qa('[data-kind]').forEach(b => b.classList.toggle('on', b.dataset.kind === k));
      s.qa('[data-for]').forEach(d => (d.hidden = d.dataset.for !== k));
      s.q('[data-hide-insumo]').hidden = k === 'insumo';
      calc();
    };
    const fillPurity = () => {
      const m = s.val('metal'); const cur = l && l.purity ? Math.round(l.purity * 1000) : (m === 'oro' ? 750 : m === 'plata' ? 925 : 950);
      const opts = [...PURITIES[m], ['custom', 'Otra pureza…']];
      const has = opts.some(([v]) => v === cur);
      s.q('[name=purity]').innerHTML = opts.map(([v, t]) => `<option value="${v}" ${(has ? v === cur : v === 'custom') ? 'selected' : ''}>${t}</option>`).join('');
      s.q('[data-custom-purity]').hidden = s.val('purity') !== 'custom';
    };
    const calc = () => {
      const qty = num(kind === 'metal' ? s.val('qty') : kind === 'piedra' ? s.val('qtyStone') : s.val('qtyInsumo'));
      const uc = num(s.val('unitCost')); const cost = uc ? uc * qty : num(s.val('cost'));
      const pur = s.val('purity') === 'custom' ? num(s.val('purityCustom')) / 1000 : num(s.val('purity')) / 1000;
      const u = kind === 'metal' ? 'g' : kind === 'piedra' ? s.val('unitStone') : s.val('unitInsumo');
      s.q('[data-ct]').hidden = s.val('unitStone') === 'ct';
      s.q('[data-calc]').innerHTML = qty ? `<b>Resumen</b>${qtyTxt(qty, u)}${kind === 'metal' && pur ? ` · metal fino ${g(qty * pur)}` : ''}${cost ? `<br>Total ${money(cost)} · ${money(cost / qty)} por ${unitName(u)}` : ''}${kind === 'metal' && pur && price(s.val('metal')) ? `<br>Valor hoy ${money(qty * pur * price(s.val('metal')))}` : ''}` : '';
    };
    s.qa('[data-kind]').forEach(b => (b.onclick = () => setKind(b.dataset.kind)));
    s.q('[name=metal]').onchange = () => { fillPurity(); calc(); };
    s.q('[name=purity]').onchange = () => { s.q('[data-custom-purity]').hidden = s.val('purity') !== 'custom'; calc(); };
    s.body.addEventListener('input', calc);
    if (used) s.qa('[name=qty],[name=qtyStone],[name=qtyInsumo],[name=cost],[name=unitCost],[name=ct],[name=purity],[name=purityCustom],[name=metal]').forEach(i => (i.disabled = true));
    fillPurity(); setKind(kind);
  }

  function lotDetail(l) {
    if (!l) return;
    const moves = INV.moves.filter(m => m.lotId === l.id);
    const usedIn = INV.pieces.filter(p => (p.components || []).some(c => c.lotId === l.id));
    const st = l.stone || {};
    const specs = l.kind === 'metal' ? [['Metal', cap(l.metal)], ['Pureza', purityName(l.metal, l.purity)], ['Color', cap(l.color)], ['Presentación', l.form], ['Metal fino disponible', g(l.qty * l.purity)]]
      : l.kind === 'piedra' ? [['Piedra', st.type], ['Corte', st.cut], ['Medida', st.size], ['Color', st.color], ['Claridad', st.clarity], ['Certificado', st.cert], ['Quilates del lote', l.ct ? nf(l.ct, 3) + ' ct' : '']]
      : [['Unidad', unitName(l.unit)]];
    sheet({
      title: `${l.code} · ${l.name}`, wide: true, sub: `${esc(lotLine(l))} · ${l.origin === 'compra' ? 'Compra' : l.origin === 'fundicion' ? 'Fundición ' + esc(l.ref) : 'Recuperado de ' + esc(l.ref)} del ${dt(l.date)}`,
      html: `
        ${l.photos && l.photos.length ? `<div class="gallery">${l.photos.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="" loading="lazy"></a>`).join('')}</div>` : ''}
        <div class="kpis small">
          <div class="kpi"><span>Disponible</span><b>${qtyTxt(l.qty, l.unit)}</b><small>de ${qtyTxt(l.qtyIn, l.unit)} que entraron</small></div>
          <div class="kpi"><span>Costo</span><b>${money(uCost(l))}</b><small>por ${unitName(l.unit)} · total ${money(l.cost)}</small></div>
          <div class="kpi"><span>Valor disponible</span><b>${money(l.qty * uCost(l))}</b><small>${marketOf(l) ? 'a precio de hoy ' + money(marketOf(l)) : 'a costo'}</small></div>
        </div>
        <dl class="specs">${specs.filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}
          ${l.supplier ? `<dt>Proveedor</dt><dd>${esc(l.supplier)}</dd>` : ''}${l.invoice ? `<dt>Factura</dt><dd>${esc(l.invoice)}</dd>` : ''}
          ${l.location ? `<dt>Ubicación</dt><dd>${esc(l.location)}</dd>` : ''}<dt>Registró</dt><dd>${esc(l.by || '—')} · ${dtt(l.createdAt)}</dd>
          ${l.sources ? `<dt>Se fundió de</dt><dd>${l.sources.map(x => `${esc(x.code)} (${g(x.qty)})`).join(', ')}${l.meltLoss ? ` · merma ${g(l.meltLoss.lossW)} (${nf(l.meltLoss.lossPct)}%)` : ''}</dd>` : ''}
          ${l.notes ? `<dt>Notas</dt><dd>${esc(l.notes)}</dd>` : ''}</dl>
        ${usedIn.length ? `<h3 class="group-title">Joyas hechas con este lote</h3><div class="items">${usedIn.map(p => { const c = p.components.find(x => x.lotId === l.id); return `<div class="item mini" data-piece="${p.id}">${thumb(p.photos, '◆')}<div><div class="item-title"><span class="code">${esc(p.code)}</span> ${esc(p.name)}</div><div class="item-sub"><span>Usó ${qtyTxt(c.qty, c.unit)}</span><span>${esc(p.orderCode || '')}</span></div></div></div>`; }).join('')}</div>` : ''}
        <h3 class="group-title">Historial (kardex)</h3>${movesTable(moves, true)}`,
      actions: [{ label: 'Etiqueta', onClick: () => printLabels([labelOfLot(l)]) }, { label: 'Ajustar', onClick: s => adjust(l, s) }, '|', { label: 'Editar', cls: 'btn-primary', onClick: s => { s.close(); editLot(l); } }],
      onMount: s => { s.qa('[data-piece]').forEach(r => (r.onclick = () => pieceDetail(INV.pieces.find(p => p.id === r.dataset.piece)))); bindMoveRows(s.body); },
    });
  }

  function adjust(l, parent) {
    sheet({
      title: `Ajustar ${l.code}`, sub: `Disponible en sistema: ${esc(qtyTxt(l.qty, l.unit))}. Todo ajuste queda registrado con motivo y responsable.`,
      html: `<div class="form">
        <div class="seg"><button type="button" class="on" data-mode="counted">Tengo físicamente…</button><button type="button" data-mode="delta">Sumar / restar</button></div>
        ${F.num('amount', 'Cantidad que hay físicamente', '', { unit: unitName(l.unit), step: '0.001' })}
        ${F.select('reason', 'Motivo', REASONS.map(r => [r, r]), 'Conteo físico')}
        ${F.area('note', 'Detalle', '', 'Explica qué pasó')}<p class="calc" data-calc></p></div>`,
      actions: ['|', { label: 'Cancelar', onClick: s => s.close() }, { label: 'Guardar ajuste', cls: 'btn-primary', onClick: async s => {
        const mode = s.q('.seg .on').dataset.mode; const a = s.val('amount');
        if (a === '') throw new Error('Escribe la cantidad');
        const r = await act('POST', `/lots/${l.id}/adjust`, { [mode]: mode === 'delta' ? num(a) : num(a), reason: s.val('reason'), note: s.val('note') });
        s.close(); parent && parent.close(); toast(r.result.delta ? `Ajuste de ${qtyTxt(r.result.delta, l.unit)} registrado ✓` : 'Sin diferencia: no se cambió nada'); refresh();
      } }],
      onMount: s => {
        const upd = () => {
          const mode = s.q('.seg .on').dataset.mode; const a = num(s.val('amount'));
          s.q('.field span').textContent = mode === 'counted' ? 'Cantidad que hay físicamente' : 'Cantidad a sumar (usa – para restar)';
          s.q('[name=amount]').min = mode === 'counted' ? '0' : '';
          const d = mode === 'counted' ? a - l.qty : a;
          s.q('[data-calc]').innerHTML = s.val('amount') === '' ? '' : `Diferencia: <b class="${d < 0 ? 'bad' : 'good'}">${d > 0 ? '+' : ''}${qtyTxt(d, l.unit)}</b> · ${money(d * uCost(l))} · queda ${qtyTxt(l.qty + d, l.unit)}`;
        };
        s.qa('[data-mode]').forEach(b => (b.onclick = () => { s.qa('[data-mode]').forEach(x => x.classList.toggle('on', x === b)); upd(); }));
        s.body.addEventListener('input', upd);
      },
    });
  }

  // Conteo ciego: se cuenta sin ver la cantidad esperada
  function count() {
    const list = INV.lots.filter(l => l.qty > 0.0005);
    if (!list.length) return toast('No hay materia prima para contar', true);
    const locs = [...new Set(list.map(l => l.location || ''))];
    sheet({
      title: 'Conteo físico (ciego)', wide: true,
      sub: 'Pesa o cuenta cada lote y escribe lo que hay. No se muestra lo esperado para que el conteo sea honesto. Deja vacío lo que no contaste.',
      html: `<div class="form">${F.select('loc', 'Ubicación a contar', [['*', 'Todas'], ...locs.map(x => [x, x || 'Sin ubicación'])], '*')}
        <div class="count-list">${list.map(l => `<label class="count-row" data-loc="${esc(l.location || '')}"><span><b class="code">${esc(l.code)}</b> ${esc(l.name)}<small>${esc(lotLine(l))}${l.location ? ' · ' + esc(l.location) : ''}</small></span><div class="unit-in"><input type="number" inputmode="decimal" step="any" min="0" data-count="${l.id}" placeholder="—"><em>${unitName(l.unit)}</em></div></label>`).join('')}</div>
        ${F.text('note', 'Nota del conteo', '', { ph: 'Ej: conteo mensual de caja fuerte' })}</div>`,
      actions: ['|', { label: 'Cancelar', onClick: s => s.close() }, { label: 'Terminar conteo', cls: 'btn-primary', onClick: async s => {
        const items = s.qa('[data-count]').filter(i => i.value !== '').map(i => ({ lotId: i.dataset.count, counted: num(i.value) }));
        if (!items.length) throw new Error('No escribiste ninguna cantidad');
        if (!confirm(`Se ajustarán las diferencias de ${items.length} lote(s). ¿Continuar?`)) return;
        const r = await act('POST', '/count', { items, note: s.val('note') });
        s.close(); refresh();
        const diffs = r.result.diffs;
        sheet({
          title: 'Resultado del conteo', sub: `${diffs.filter(d => Math.abs(d.delta) >= 0.0005).length} diferencias ajustadas`,
          html: `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Lote</th><th class="r">Sistema</th><th class="r">Contado</th><th class="r">Diferencia</th></tr></thead><tbody>${diffs.map(d => `<tr><td><b class="code">${esc(d.code)}</b> ${esc(d.name)}</td><td class="r">${qtyTxt(d.expected, d.unit)}</td><td class="r">${qtyTxt(d.counted, d.unit)}</td><td class="r ${d.delta < -0.0005 ? 'bad' : d.delta > 0.0005 ? 'good' : ''}">${d.delta > 0 ? '+' : ''}${qtyTxt(d.delta, d.unit)}</td></tr>`).join('')}</tbody></table></div>`,
          actions: ['|', { label: 'Listo', cls: 'btn-primary', onClick: s2 => s2.close() }],
        });
      } }],
      onMount: s => { s.q('[name=loc]').onchange = () => s.qa('.count-row').forEach(r => (r.hidden = s.val('loc') !== '*' && r.dataset.loc !== s.val('loc'))); },
    });
  }

  // Fundición / aleación
  function melt() {
    const gLots = l => l.unit === 'g';
    if (!INV.lots.some(l => gLots(l) && l.qty > 0)) return toast('Primero registra metal en gramos', true);
    sheet({
      title: 'Fundición o aleación', wide: true,
      sub: 'Ej: 750 g de oro 24k + 250 g de liga = oro 18k. También sirve para refinar o fundir chatarra y recuperados.',
      html: `<div class="form"><h3 class="group-title">Entra a la fundición</h3>${linesHtml}
        <h3 class="group-title">Sale de la fundición</h3>
        ${F.row3(F.select('metal', 'Metal', METALS, 'oro'), F.select('purity', 'Pureza resultante', [], ''), F.select('color', 'Color', [['', '—'], ...COLORS.map(c => [c.toLowerCase(), c])], ''))}
        <div class="row row3" data-custom-purity hidden>${F.num('purityCustom', 'Pureza (milésimas)', '', { ph: 'Ej: 750' })}</div>
        ${F.row3(F.num('weight', 'Peso que salió', '', { unit: 'g', step: '0.001', req: true }), F.select('form', 'Presentación', FORMS.map(f => [f, f]), 'Granalla'), F.select('location', 'Ubicación', locOpts(), INV.settings.locations[0] || ''))}
        ${F.text('name', 'Nombre del lote nuevo', '', { ph: 'Ej: Oro 18k amarillo' })}
        <div class="calc" data-calc></div></div>`,
      actions: ['|', { label: 'Cancelar', onClick: s => s.close() }, { label: 'Registrar fundición', cls: 'btn-gold', onClick: async s => {
        const inputs = s.getLines();
        if (!inputs.length) throw new Error('Agrega lo que entra a la fundición');
        const pick = s.val('purity');
        const r = await act('POST', '/melt', { inputs, metal: s.val('metal'), purity: pick === 'custom' ? num(s.val('purityCustom')) : num(pick), color: s.val('color'), weight: num(s.val('weight')), form: s.val('form'), location: s.val('location'), name: s.val('name') });
        s.close(); toast(`Fundición lista: lote ${r.result.code} (merma ${g(r.result.meltLoss.lossW)}) ✓`); refresh();
      } }],
      onMount: s => {
        s.getLines = lines(s.body, { filter: gLots, addLabel: '+ Agregar otro metal o liga' });
        const fill = () => { const m = s.val('metal'); s.q('[name=purity]').innerHTML = [...PURITIES[m], ['custom', 'Otra pureza…']].map(([v, t]) => `<option value="${v}" ${v === (m === 'oro' ? 750 : 925) ? 'selected' : ''}>${t}</option>`).join(''); };
        const calc = () => {
          s.q('[data-custom-purity]').hidden = s.val('purity') !== 'custom';
          const ins = s.getLines(); let w = 0, f = 0;
          ins.forEach(i => { const l = lot(i.lotId); if (l) { w += i.qty; f += l.kind === 'metal' ? i.qty * l.purity : 0; } });
          const out = num(s.val('weight')); const p = (s.val('purity') === 'custom' ? num(s.val('purityCustom')) : num(s.val('purity'))) / 1000;
          s.q('[data-calc]').innerHTML = w ? `Entra ${g(w)} (fino ${g(f)})${w ? ` · pureza mezcla ${nf(f / w * 1000, 1)}` : ''}${out ? `<br>Sale ${g(out)} (fino ${g(out * p)}) · <b class="${out > w ? 'bad' : ''}">merma ${g(w - out)} (${nf((w - out) / w * 100)}%)</b>${out * p > f + 0.01 ? '<br><b class="bad">Con esa pureza saldría más fino del que entró: revisa la pureza.</b>' : ''}` : ''}` : '';
        };
        s.q('[name=metal]').onchange = () => { fill(); calc(); };
        s.body.addEventListener('input', calc); s.body.addEventListener('change', calc); s.body.addEventListener('lines', calc);
        fill();
      },
    });
  }

  /* ===== Órdenes de taller ===== */
  let ordF = 'abierta';
  view('inv-orders', 'Órdenes de taller', () => {
    P.topButton('Nueva orden', () => newOrder());
    const list = INV.orders.filter(o => ordF === 'todas' || o.status === ordF);
    $('#content').innerHTML = `
      <div class="seg">${[['abierta', 'En taller'], ['terminada', 'Terminadas'], ['cancelada', 'Canceladas'], ['todas', 'Todas']].map(([k, l]) => `<button class="${ordF === k ? 'on' : ''}" data-k="${k}">${l} <small>${k === 'todas' ? INV.orders.length : INV.orders.filter(o => o.status === k).length}</small></button>`).join('')}</div>
      ${list.length ? `<div class="items">${list.map(o => {
        const net = netOf(o); const metalW = net.filter(n => n.lot && n.lot.kind === 'metal').reduce((s, n) => s + n.qty, 0);
        const late = o.status === 'abierta' && o.due && o.due < P.today();
        const loss = o.result && o.result.issuedW ? o.result.lossPct : null;
        const lim = o.expectedLoss ?? INV.settings.lossAlert;
        return `<div class="item" data-id="${o.id}">${thumb(o.photos, '⚒')}
          <div><div class="item-title"><span class="code">${esc(o.code)}</span> ${esc(o.name)}</div>
            <div class="item-sub">${o.artisan ? `<span>◎ ${esc(o.artisan)}</span>` : ''}<span>${dt(o.createdAt)}</span>${o.due ? `<span class="${late ? 'bad' : ''}">Entrega ${P.fmtDate(o.due)}${late ? ' · atrasada' : ''}</span>` : ''}
              ${o.client ? `<span>${esc(o.client)}</span>` : ''}${o.status === 'cancelada' ? '<span class="pill off">Cancelada</span>' : ''}</div></div>
          <div class="item-qty">${o.status === 'terminada' ? `<b class="${loss > lim ? 'bad' : 'good'}">${loss === null ? '—' : nf(loss) + '%'}</b><small>merma · ${esc(o.result.pieceCode)}</small>` : `<b>${g(metalW)}</b><small>metal en taller</small>`}</div>
        </div>`;
      }).join('')}</div>` : `<div class="empty-state"><h3>${INV.orders.length ? 'No hay órdenes aquí' : 'Aún no hay órdenes de taller'}</h3><p>Una orden es la "bolsa de trabajo" de cada joya: registra el material que se entrega al artesano, los pesajes por etapa, lo que devuelve y calcula la merma al terminar.</p><button class="btn btn-gold" id="firstOrd">+ Nueva orden</button></div>`}`;
    $('#content').querySelectorAll('.seg button').forEach(b => (b.onclick = () => { ordF = b.dataset.k; refresh(); }));
    $('#firstOrd')?.addEventListener('click', () => newOrder());
    $('#content').querySelectorAll('.item').forEach(r => (r.onclick = () => orderDetail(INV.orders.find(o => o.id === r.dataset.id))));
  });

  function netOf(o) {
    const map = new Map();
    const add = (e, sign) => { const c = map.get(e.lotId) || { lotId: e.lotId, given: 0, back: 0, qty: 0, cost: 0, fine: 0, ct: 0 }; c.qty += sign * e.qty; c.cost += sign * e.cost; c.fine += sign * (e.fine || 0); c.ct += sign * (e.ct || 0); if (sign > 0) c.given += e.qty; else c.back += e.qty; map.set(e.lotId, c); };
    (o.issues || []).forEach(e => add(e, 1)); (o.returns || []).forEach(e => add(e, -1));
    return [...map.values()].map(x => ({ ...x, lot: lot(x.lotId) }));
  }

  function newOrder(fromRequest) {
    const reqs = (P.D.requests || []).filter(r => !['entregado', 'cancelado'].includes(r.status));
    const s = sheet({
      title: 'Nueva orden de taller', wide: true, sub: 'Registra qué se va a fabricar y el material que se entrega al artesano.',
      html: `<div class="form">
        ${reqs.length ? F.select('requestId', 'Viene de una solicitud "Joya a medida"', [['', '— No —'], ...reqs.map(r => [r.id, `${r.proposal ? r.proposal.title : r.pieceType} · ${r.name}`])], fromRequest || '') : ''}
        ${F.row(F.text('name', 'Joya a fabricar', '', { req: true, ph: 'Ej: Anillo con logo ACME' }), F.select('pieceType', 'Tipo', PIECE_TYPES.map(t => [t, t]), 'Anillo'))}
        ${F.row3(F.text('artisan', 'Artesano / orfebre', '', { list: 'dlPeople2' }), F.text('size', 'Medida', '', { ph: 'Ej: talla 7, 45 cm' }), F.date('due', 'Fecha de entrega'))}
        ${F.row(F.text('client', 'Cliente', '', { ph: 'Opcional' }), F.num('expectedLoss', 'Merma esperada', '', { unit: '%', hint: `Si la merma real la supera, te aviso. Vacío = ${INV.settings.lossAlert}%` }))}
        ${datalist('dlPeople2', people())}
        <h3 class="group-title">Material que se entrega ahora</h3>
        <p class="hint">Elige de qué lote sale el material y cuánto. Puedes entregar más después.</p>
        ${linesHtml}
        ${F.photos('Fotos / diseño', 'Boceto, diseño o foto del material entregado en la báscula.')}
        ${F.area('notes', 'Instrucciones', '', 'Detalles del diseño, grabado, acabado…')}
      </div>`,
      actions: ['|', { label: 'Cancelar', onClick: s => s.close() }, { label: 'Crear orden', cls: 'btn-gold', onClick: async s => {
        if (!s.val('name')) throw new Error('Escribe qué joya se va a fabricar');
        const body = { name: s.val('name'), pieceType: s.val('pieceType'), artisan: s.val('artisan'), size: s.val('size'), due: s.val('due'), client: s.val('client'), expectedLoss: s.val('expectedLoss'), requestId: s.val('requestId'), notes: s.val('notes'), photos: s.getPhotos('photos'), issues: s.getLines() };
        const r = await act('POST', '/orders', body);
        if (body.requestId) { try { const rq = P.D.requests.find(x => x.id === body.requestId); Object.assign(rq, await api(`/api/admin/requests/${body.requestId}`, { method: 'PUT', body: { status: 'en_produccion' } })); } catch {} }
        s.close(); toast(`Orden ${r.result.code} creada ✓`); ordF = 'abierta'; P.go('inv-orders'); orderDetail(INV.orders.find(o => o.id === r.result.id));
      } }],
    });
    s.getLines = lines(s.body, { stage: 'Entrega inicial' });
    s.getPhotos = P.mountImages(s.body, { photos: [] });
    const rq = s.q('[name=requestId]');
    if (rq) {
      const fill = () => {
        const r = reqs.find(x => x.id === rq.value); if (!r) return;
        const p = r.proposal || {};
        s.q('[name=name]').value = p.title || `${r.pieceType} para ${r.name}`;
        const t = PIECE_TYPES.find(x => x.toLowerCase() === String(r.pieceType || '').toLowerCase()); if (t) s.q('[name=pieceType]').value = t;
        s.q('[name=client]').value = r.name; if (p.size) s.q('[name=size]').value = p.size;
        s.q('[name=notes]').value = [p.summary, p.metal && 'Metal: ' + p.metal, p.stones && 'Piedras: ' + p.stones, p.engraving && 'Grabado: ' + p.engraving, p.finish && 'Acabado: ' + p.finish, ...(p.details || [])].filter(Boolean).join('\n');
      };
      rq.onchange = fill; if (fromRequest) fill();
    }
  }

  function orderDetail(o) {
    if (!o) return;
    const net = netOf(o);
    const metal = net.filter(n => n.lot && n.lot.kind === 'metal');
    const metalW = metal.reduce((s, n) => s + n.qty, 0);
    const open = o.status === 'abierta';
    const res = o.result;
    const lim = o.expectedLoss ?? INV.settings.lossAlert;
    const weighs = o.weighings || [];
    const req = o.requestId && (P.D.requests || []).find(r => r.id === o.requestId);
    sheet({
      title: `${o.code} · ${o.name}`, wide: true,
      sub: `${esc(o.pieceType || '')}${o.size ? ' · ' + esc(o.size) : ''}${o.artisan ? ' · ◎ ' + esc(o.artisan) : ''} · ${open ? 'En taller' : o.status === 'terminada' ? 'Terminada ' + dt(o.finishedAt) : 'Cancelada'}`,
      html: `
        ${res ? `<div class="kpis small">
          <div class="kpi"><span>Metal entregado</span><b>${g(res.issuedW)}</b><small>fino ${g(res.issuedFine)}</small></div>
          <div class="kpi"><span>En la joya</span><b>${g(res.metalWeight)}</b><small>peso total ${g(res.totalWeight)}</small></div>
          <div class="kpi"><span>Recuperado</span><b>${g(res.scrapW)}</b><small>volvió al inventario</small></div>
          <div class="kpi ${res.lossPct > lim ? 'warn' : ''}"><span>Merma</span><b>${nf(res.lossPct)}%</b><small>${g(res.lossW)} · ${money(res.lossCost)}</small></div>
          <div class="kpi"><span>Costo de la joya</span><b>${money(res.totalCost)}</b><small>material ${money(res.materialsCost - res.scrapCost)} + mano de obra ${money(res.laborCost + res.extraCost)}</small></div>
        </div>` : `<div class="kpis small"><div class="kpi"><span>Metal en taller</span><b>${g(metalW)}</b><small>fino ${g(metal.reduce((s, n) => s + n.fine, 0))}</small></div>
          <div class="kpi"><span>Costo del material</span><b>${money(net.reduce((s, n) => s + n.cost, 0))}</b><small>${net.length} lote(s)</small></div>
          ${weighs.length ? `<div class="kpi"><span>Último pesaje</span><b>${g(weighs[weighs.length - 1].weight)}</b><small>${esc(weighs[weighs.length - 1].stage)}</small></div>` : ''}
          ${o.due ? `<div class="kpi ${o.due < P.today() ? 'warn' : ''}"><span>Entrega</span><b>${P.fmtDate(o.due)}</b><small>${o.due < P.today() ? 'atrasada' : ''}</small></div>` : ''}</div>`}
        ${req ? `<p class="hint">Solicitud de cliente: <b>${esc(req.name)}</b> · ${esc(req.phone)}</p>` : ''}
        ${o.notes ? `<p class="notes">${esc(o.notes)}</p>` : ''}
        ${o.photos && o.photos.length ? `<div class="gallery">${o.photos.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="" loading="lazy"></a>`).join('')}</div>` : ''}
        <h3 class="group-title">Material (trazabilidad)</h3>
        ${net.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Lote</th><th class="r">Entregado</th><th class="r">Devuelto</th><th class="r">Usado</th><th class="r">Costo</th></tr></thead><tbody>
          ${net.map(n => `<tr class="click" data-lot="${n.lotId}"><td><b class="code">${esc(n.lot ? n.lot.code : '?')}</b> ${esc(n.lot ? n.lot.name : '')}<small class="block">${n.lot ? esc(lotLine(n.lot)) + ' · comprado ' + dt(n.lot.date) + (n.lot.supplier ? ' · ' + esc(n.lot.supplier) : '') : ''}</small></td><td class="r">${qtyTxt(n.given, n.lot && n.lot.unit)}</td><td class="r">${n.back ? qtyTxt(n.back, n.lot && n.lot.unit) : '—'}</td><td class="r"><b>${qtyTxt(n.qty, n.lot && n.lot.unit)}</b>${n.ct ? `<small class="block">${nf(n.ct, 3)} ct</small>` : ''}</td><td class="r">${money(n.cost)}</td></tr>`).join('')}
          </tbody></table></div>` : '<p class="hint">Aún no se ha entregado material.</p>'}
        <h3 class="group-title">Pesajes por etapa</h3>
        ${weighs.length ? `<div class="timeline">${weighs.map((w, i) => { const prev = i ? weighs[i - 1].weight : metalW || null; const d = prev ? w.weight - prev : 0; return `<div class="tl"><b>${esc(w.stage)}</b><span>${g(w.weight)}${i || metalW ? ` <em class="${d < 0 ? 'bad' : ''}">${d > 0 ? '+' : ''}${g(d)}</em>` : ''}</span><small>${dtt(w.at)}${w.by ? ' · ' + esc(w.by) : ''}${w.note ? ' · ' + esc(w.note) : ''}</small>${w.photo ? `<a href="${esc(w.photo)}" target="_blank" rel="noopener"><img src="${esc(w.photo)}" alt=""></a>` : ''}</div>`; }).join('')}</div>` : `<p class="hint">${open ? 'Pesa la pieza al terminar cada etapa (fundición, armado, pulido…) para saber dónde se pierde el metal.' : 'Sin pesajes.'}</p>`}
        ${o.cancelReason ? `<p class="hint">Motivo de cancelación: ${esc(o.cancelReason)}</p>` : ''}`,
      actions: open ? [
        { label: 'Cancelar orden', cls: 'btn-danger-ghost', onClick: async s => { const why = prompt('¿Por qué se cancela? Todo el material vuelve a sus lotes.'); if (why === null) return; await act('POST', `/orders/${o.id}/cancel`, { reason: why }); s.close(); toast('Orden cancelada y material devuelto ✓'); refresh(); } },
        { label: 'Hoja de orden', onClick: () => printOrder(o) }, '|',
        { label: '+ Material', onClick: s => issueMore(o, s) },
        { label: 'Devolver', onClick: s => giveBack(o, s) },
        { label: 'Pesaje', onClick: s => weigh(o, s) },
        { label: 'Terminar joya', cls: 'btn-gold', onClick: s => finish(o, s) },
      ] : [{ label: 'Hoja de orden', onClick: () => printOrder(o) }, '|', ...(res ? [{ label: `Ver joya ${res.pieceCode}`, cls: 'btn-primary', onClick: s => { s.close(); pieceDetail(INV.pieces.find(p => p.id === res.pieceId)); } }] : [])],
      onMount: s => s.qa('[data-lot]').forEach(r => (r.onclick = () => lotDetail(lot(r.dataset.lot)))),
    });
  }
  const reopen = (o, parent) => { parent.close(); orderDetail(INV.orders.find(x => x.id === o.id)); };

  function issueMore(o, parent) {
    sheet({
      title: `Entregar material · ${o.code}`, wide: true,
      html: `<div class="form">${F.select('stage', 'Etapa', STAGES.map(x => [x, x]), 'Armado')}${linesHtml}</div>`,
      actions: ['|', { label: 'Cancelar', onClick: s => s.close() }, { label: 'Entregar', cls: 'btn-gold', onClick: async s => {
        const items = s.getLines(); if (!items.length) throw new Error('Agrega el material y la cantidad');
        await act('POST', `/orders/${o.id}/issue`, { items, stage: s.val('stage') });
        s.close(); toast('Material entregado ✓'); reopen(o, parent); refresh();
      } }],
      onMount: s => (s.getLines = lines(s.body)),
    });
  }
  function giveBack(o, parent) {
    const net = netOf(o).filter(n => n.qty > 0.0005 && n.lot);
    if (!net.length) return toast('No hay material para devolver', true);
    sheet({
      title: `Devolver sobrante · ${o.code}`, sub: 'El material que el artesano regresa vuelve a su lote original.',
      html: `<div class="form">${F.select('lotId', 'Lote', net.map(n => [n.lotId, `${n.lot.code} · ${n.lot.name} — en taller ${qtyTxt(n.qty, n.lot.unit)}`]))}${F.num('qty', 'Cantidad que regresa', '', { step: '0.001' })}${F.text('note', 'Nota', '', { ph: 'Ej: sobrante de lámina' })}</div>`,
      actions: ['|', { label: 'Cancelar', onClick: s => s.close() }, { label: 'Devolver al inventario', cls: 'btn-primary', onClick: async s => {
        await act('POST', `/orders/${o.id}/return`, { lotId: s.val('lotId'), qty: num(s.val('qty')), note: s.val('note') });
        s.close(); toast('Devolución registrada ✓'); reopen(o, parent); refresh();
      } }],
    });
  }
  function weigh(o, parent) {
    let photo = '';
    sheet({
      title: `Pesaje · ${o.code}`, sub: 'Pesa la pieza al terminar la etapa. Foto de la báscula como respaldo.',
      html: `<div class="form">${F.row(F.select('stage', 'Etapa', STAGES.map(x => [x, x]), STAGES[Math.min((o.weighings || []).length, STAGES.length - 1)]), F.num('weight', 'Peso', '', { unit: 'g', step: '0.001' }))}
        <button type="button" class="btn btn-ghost" data-photo>◉ Foto de la báscula</button><div data-prev></div>${F.text('note', 'Nota', '')}</div>`,
      actions: ['|', { label: 'Cancelar', onClick: s => s.close() }, { label: 'Guardar pesaje', cls: 'btn-primary', onClick: async s => {
        await act('POST', `/orders/${o.id}/weigh`, { stage: s.val('stage'), weight: num(s.val('weight')), note: s.val('note'), photo });
        s.close(); toast('Pesaje guardado ✓'); reopen(o, parent);
      } }],
      onMount: s => (s.q('[data-photo]').onclick = async () => {
        const f = await PavCamera.open({ title: 'Foto de la báscula', hint: 'Que se lea bien el número de la báscula.' }); if (!f) return;
        toast('Subiendo foto…'); try { photo = await P.uploadFile(f, 1400); s.q('[data-prev]').innerHTML = `<img class="prev" src="${esc(photo)}" alt="">`; toast('Foto lista ✓'); } catch (err) { toast(err.message, true); }
      }),
    });
  }

  function finish(o, parent) {
    const net = netOf(o).filter(n => n.qty > 0.0005 && n.lot);
    const metal = net.filter(n => n.lot.kind === 'metal'), stones = net.filter(n => n.lot.kind === 'piedra');
    const issuedW = metal.reduce((s, n) => s + n.qty, 0), issuedFine = metal.reduce((s, n) => s + n.fine, 0);
    const metalCost = metal.reduce((s, n) => s + n.cost, 0), matCost = net.reduce((s, n) => s + n.cost, 0);
    const ct = stones.reduce((s, n) => s + (n.ct || (n.lot.unit === 'ct' ? n.qty : 0)), 0);
    const avgP = issuedW ? issuedFine / issuedW : 0;
    const lim = o.expectedLoss ?? INV.settings.lossAlert;
    const last = (o.weighings || []).slice(-1)[0];
    sheet({
      title: `Terminar joya · ${o.code}`, wide: true,
      sub: `Metal entregado: ${g(issuedW)} (fino ${g(issuedFine)})${ct ? ` · piedras ${nf(ct, 3)} ct` : ''}. Pesa la joya terminada y el metal que sobró.`,
      html: `<div class="form">
        ${F.row3(F.num('totalWeight', 'Peso total de la joya', last ? last.weight : '', { unit: 'g', step: '0.001', req: true }), F.num('metalWeight', 'Peso del metal', '', { unit: 'g', step: '0.001', hint: ct ? `Se calcula solo: total − piedras (${nf(ct, 3)} ct = ${g(ct * 0.2)})` : 'Igual al peso total si no lleva piedras' }), F.select('purity', 'Pureza de la joya', [[Math.round(avgP * 1000), `Promedio entregado (${nf(avgP * 1000, 1)})`], ...(PURITIES[metal[0] ? metal[0].lot.metal : 'oro'] || [])], Math.round(avgP * 1000)))}
        ${F.row3(F.num('scrapWeight', 'Metal recuperado', '', { unit: 'g', step: '0.001', hint: 'Limalla, sobrantes, polvo de pulido que se recoge. Vuelve al inventario.' }), F.money('laborCost', 'Mano de obra'), F.money('extraCost', 'Otros costos', '', { hint: 'Grabado, baño, certificado…' }))}
        <div class="calc big" data-calc></div>
        <h3 class="group-title">La joya</h3>
        ${F.row3(F.text('name', 'Nombre', o.name), F.money('price', 'Precio de venta'), F.select('location', 'Ubicación', locOpts(), INV.settings.locations.includes('Vitrina') ? 'Vitrina' : INV.settings.locations[0] || ''))}
        ${F.photos('Fotos de la joya terminada', 'Varias fotos: frente, lado y en la báscula. Se usan también si la publicas en la tienda.')}
        ${F.area('notes', 'Notas', '')}
      </div>`,
      actions: ['|', { label: 'Cancelar', onClick: s => s.close() }, { label: 'Terminar y dar de alta', cls: 'btn-gold', onClick: async s => {
        const c = s.compute();
        if (metal.length && !(c.mw > 0)) throw new Error('Indica el peso de la joya');
        if (c.lossW < -0.01) throw new Error('La joya y lo recuperado pesan más que el metal entregado. Revisa los pesos.');
        if (c.pct > lim && !confirm(`La merma es ${nf(c.pct)}%, mayor al ${nf(lim)}% esperado. ¿Terminar de todos modos?`)) return;
        const r = await act('POST', `/orders/${o.id}/finish`, { totalWeight: num(s.val('totalWeight')), metalWeight: s.val('metalWeight'), purity: num(s.val('purity')), scrapWeight: num(s.val('scrapWeight')), laborCost: num(s.val('laborCost')), extraCost: num(s.val('extraCost')), name: s.val('name'), price: num(s.val('price')), location: s.val('location'), photos: s.getPhotos('photos'), notes: s.val('notes') });
        s.close(); parent.close(); toast(`Joya ${r.result.code} dada de alta ✓`); refresh(); pieceDetail(r.result);
      } }],
      onMount: s => {
        s.getPhotos = P.mountImages(s.body, { photos: [] });
        s.compute = () => {
          const tw = num(s.val('totalWeight'));
          const mw = s.val('metalWeight') !== '' ? num(s.val('metalWeight')) : Math.max(0, tw - ct * 0.2);
          const p = num(s.val('purity')) / 1000 || avgP; const sw = num(s.val('scrapWeight'));
          const lossW = issuedW - mw - sw, lossFine = issuedFine - mw * p - sw * avgP;
          const pct = issuedW ? lossW / issuedW * 100 : 0;
          const scrapCost = issuedFine ? metalCost * sw * avgP / issuedFine : 0;
          const lossCost = issuedFine ? metalCost * Math.max(0, lossFine) / issuedFine : 0;
          const total = matCost - scrapCost + num(s.val('laborCost')) + num(s.val('extraCost'));
          return { tw, mw, lossW, lossFine, pct, lossCost, total };
        };
        const upd = () => {
          const c = s.compute();
          s.q('[name=metalWeight]').placeholder = c.tw ? nf(c.mw, 3) : '';
          s.q('[data-calc]').innerHTML = !metal.length ? `Costo de la joya: <b>${money(c.total)}</b>` : c.tw || s.val('metalWeight') ? `
            <div><span>Metal en la joya</span><b>${g(c.mw)}</b></div>
            <div><span>Merma</span><b class="${c.lossW < -0.01 || c.pct > lim ? 'bad' : 'good'}">${g(c.lossW)} · ${nf(c.pct)}%</b><small>${c.lossW < -0.01 ? 'pesa más de lo entregado' : c.pct > lim ? `más del ${nf(lim)}% esperado` : `dentro del ${nf(lim)}% esperado`}</small></div>
            <div><span>Valor perdido</span><b>${money(c.lossCost)}</b></div>
            <div><span>Costo de la joya</span><b>${money(c.total)}</b>${num(s.val('price')) ? `<small>margen ${money(num(s.val('price')) - c.total)} (${nf((num(s.val('price')) - c.total) / num(s.val('price')) * 100, 0)}%)</small>` : ''}</div>` : '<span class="hint">Escribe el peso de la joya para calcular la merma.</span>';
        };
        s.body.addEventListener('input', upd); s.body.addEventListener('change', upd); upd();
      },
    });
  }

  /* ===== Joyas en stock ===== */
  let pcF = { st: 'stock', q: '' };
  view('inv-pieces', 'Joyas en stock', () => {
    P.topButton('Alta de joya', () => editPiece());
    const q = pcF.q.toLowerCase();
    const list = INV.pieces.filter(p => (pcF.st === 'todas' || (pcF.st === 'stock' ? !['vendida', 'baja'].includes(p.status) : p.status === pcF.st)) &&
      (!q || [p.code, p.name, p.metal, p.location, p.orderCode].join(' ').toLowerCase().includes(q)));
    $('#content').innerHTML = `
      <div class="seg">${[['stock', 'En stock'], ['apartada', 'Apartadas'], ['vendida', 'Vendidas'], ['todas', 'Todas']].map(([k, l]) => `<button class="${pcF.st === k ? 'on' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
      <div class="list-tools"><input type="search" id="pq2" placeholder="Buscar por código, nombre, ubicación…" value="${esc(pcF.q)}"></div>
      ${list.length ? `<div class="items">${list.map(p => `
        <div class="item" data-id="${p.id}">${thumb(p.photos, '◆')}
          <div><div class="item-title"><span class="code">${esc(p.code)}</span> ${esc(p.name)}</div>
            <div class="item-sub"><span class="pill ${(PSTATUS[p.status] || [])[1] || ''}">${(PSTATUS[p.status] || [p.status])[0]}</span>${p.metal ? `<span>${esc(cap(p.metal))} ${purityName(p.metal, p.purity)}</span>` : ''}${p.totalWeight ? `<span>${g(p.totalWeight)}</span>` : ''}${p.location ? `<span>${esc(p.location)}</span>` : ''}${p.productId ? '<span class="pill on">En tienda</span>' : ''}</div></div>
          <div class="item-qty"><b>${p.price ? money(p.price) : '—'}</b><small>costo ${money(p.cost)}</small></div>
        </div>`).join('')}</div>` : `<div class="empty-state"><h3>${INV.pieces.length ? 'Nada con ese filtro' : 'Aún no hay joyas en stock'}</h3><p>Las joyas aparecen aquí al terminar una orden de taller, o dalas de alta directamente si las compraste hechas.</p><button class="btn btn-gold" id="firstPc">+ Alta de joya</button></div>`}`;
    $('#content').querySelectorAll('.seg button').forEach(b => (b.onclick = () => { pcF.st = b.dataset.k; refresh(); }));
    $('#pq2').oninput = e => { pcF.q = e.target.value; const pos = e.target.selectionStart; refresh(); setTimeout(() => { const i = $('#pq2'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }, 30); };
    $('#firstPc')?.addEventListener('click', () => editPiece());
    $('#content').querySelectorAll('.item').forEach(r => (r.onclick = () => pieceDetail(INV.pieces.find(p => p.id === r.dataset.id))));
  });

  function pieceDetail(p) {
    if (!p) return;
    p = INV.pieces.find(x => x.id === p.id) || p;
    const ord = p.orderId && INV.orders.find(o => o.id === p.orderId);
    const moves = INV.moves.filter(m => m.pieceId === p.id);
    sheet({
      title: `${p.code} · ${p.name}`, wide: true,
      sub: `${(PSTATUS[p.status] || [p.status])[0]}${p.location ? ' · ' + esc(p.location) : ''} · ${p.origin === 'taller' ? 'Hecha en taller (' + esc(p.orderCode) + ')' : 'Alta directa'} · ${dt(p.createdAt)}`,
      html: `
        ${p.photos && p.photos.length ? `<div class="gallery">${p.photos.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="" loading="lazy"></a>`).join('')}</div>` : ''}
        <div class="kpis small">
          <div class="kpi"><span>Peso</span><b>${g(p.totalWeight)}</b><small>${p.metalWeight ? 'metal ' + g(p.metalWeight) : ''}${p.stonesCt ? ' · piedras ' + nf(p.stonesCt, 3) + ' ct' : ''}</small></div>
          <div class="kpi"><span>Metal</span><b>${esc(cap(p.metal) || '—')}</b><small>${purityName(p.metal, p.purity)}${p.metalWeight && p.purity ? ' · fino ' + g(p.metalWeight * p.purity) : ''}</small></div>
          <div class="kpi"><span>Costo</span><b>${money(p.cost)}</b><small>${p.laborCost ? 'mano de obra ' + money(p.laborCost) : ''}</small></div>
          <div class="kpi"><span>Precio</span><b>${p.price ? money(p.price) : '—'}</b><small>${p.price ? 'margen ' + nf((p.price - p.cost) / p.price * 100, 0) + '%' : ''}</small></div>
        </div>
        ${p.status === 'vendida' ? `<p class="hint">Vendida el ${dt(p.soldAt)} en ${money(p.soldPrice)}${p.soldTo ? ' a ' + esc(p.soldTo) : ''}.</p>` : ''}
        ${p.components && p.components.length ? `<h3 class="group-title">Trazabilidad: de qué está hecha</h3>
          <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Lote</th><th class="r">Usado</th><th class="r">Fino</th><th class="r">Costo</th></tr></thead><tbody>
          ${p.components.map(c => `<tr class="click" data-lot="${c.lotId}"><td><b class="code">${esc(c.code)}</b> ${esc(c.name)}<small class="block">${c.origin === 'compra' ? 'Compra del ' + dt(c.lotDate) : c.origin === 'fundicion' ? 'Fundido el ' + dt(c.lotDate) : 'Recuperado ' + dt(c.lotDate)}${c.supplier ? ' · ' + esc(c.supplier) : ''}</small></td><td class="r">${qtyTxt(c.qty, c.unit)}${c.ct ? `<small class="block">${nf(c.ct, 3)} ct</small>` : ''}</td><td class="r">${c.fine ? g(c.fine) : '—'}</td><td class="r">${money(c.cost)}</td></tr>`).join('')}
          </tbody></table></div>
          ${ord && ord.result ? `<p class="hint" style="margin-top:8px">Orden ${esc(ord.code)}${ord.artisan ? ' · ' + esc(ord.artisan) : ''}: merma ${g(ord.result.lossW)} (${nf(ord.result.lossPct)}%), recuperado ${g(ord.result.scrapW)}. <a href="#" data-ord>Ver orden</a></p>` : ''}` : p.stonesText || p.supplier ? `<dl class="specs">${p.stonesText ? `<dt>Piedras</dt><dd>${esc(p.stonesText)}</dd>` : ''}${p.supplier ? `<dt>Proveedor</dt><dd>${esc(p.supplier)}</dd>` : ''}</dl>` : ''}
        ${p.notes ? `<p class="notes">${esc(p.notes)}</p>` : ''}
        <h3 class="group-title">Estado y ubicación</h3>
        <div class="form">${F.row3(F.select('status', 'Estado', Object.entries(PSTATUS).map(([k, [l]]) => [k, l]), p.status), F.select('location', 'Ubicación', locOpts(p.location), p.location), F.money('price', 'Precio de venta', p.price || ''))}
          <div class="row row3" data-sold hidden>${F.money('soldPrice', 'Precio vendido', p.soldPrice || p.price || '')}${F.text('soldTo', 'Cliente', p.soldTo || '')}</div></div>
        <h3 class="group-title">Historial</h3>${movesTable(moves, true)}`,
      actions: [{ label: 'Etiqueta', onClick: () => printLabels([labelOfPiece(p)]) },
        { label: p.productId ? 'Actualizar en tienda' : 'Publicar en tienda', onClick: async s => {
          const cats = P.D.categories;
          let categoryId = '';
          if (!p.productId && cats.length) { const t = PIECE_TYPES.find(x => x === p.pieceType); const c = cats.find(c => t && c.name.toLowerCase().startsWith(t.toLowerCase().slice(0, 4))); categoryId = c ? c.id : ''; }
          if (!p.price && !confirm('Esta joya no tiene precio. ¿Publicarla igual?')) return;
          const r = await act('POST', `/pieces/${p.id}/publish`, { categoryId });
          const i = P.D.products.findIndex(x => x.id === r.product.id); if (i >= 0) P.D.products[i] = r.product; else P.D.products.unshift(r.product);
          s.close(); toast('Publicada en la tienda ✓ (revísala en Productos)'); pieceDetail(p);
        } }, '|',
        { label: 'Editar', onClick: s => { s.close(); editPiece(p); } },
        { label: 'Guardar', cls: 'btn-primary', onClick: async s => {
          const body = { status: s.val('status'), location: s.val('location'), price: num(s.val('price')) };
          if (body.status === 'vendida') { body.soldPrice = num(s.val('soldPrice')); body.soldTo = s.val('soldTo'); }
          await act('PUT', `/pieces/${p.id}`, body);
          if (p.productId) { const pr = P.D.products.find(x => x.id === p.productId); if (pr && body.status === 'vendida' && pr.available !== false) { try { Object.assign(pr, await api(`/api/admin/products/${pr.id}`, { method: 'PUT', body: { available: false } })); toast('Se marcó como agotada en la tienda'); } catch {} } }
          s.close(); toast('Guardado ✓'); refresh();
        } }],
      onMount: s => {
        const sold = () => (s.q('[data-sold]').hidden = s.val('status') !== 'vendida');
        s.q('[name=status]').addEventListener('change', sold); sold();
        s.qa('[data-lot]').forEach(r => (r.onclick = () => lotDetail(lot(r.dataset.lot))));
        s.q('[data-ord]')?.addEventListener('click', e => { e.preventDefault(); orderDetail(ord); });
        bindMoveRows(s.body);
      },
    });
  }

  function editPiece(p) {
    const editing = !!p, fromShop = !p || p.origin === 'compra';
    const s = sheet({
      title: editing ? `Editar ${p.code}` : 'Alta de joya terminada', wide: true,
      sub: editing ? '' : 'Para joyas que compraste hechas o que ya tenías. Las que fabricas en taller se dan de alta solas al terminar la orden.',
      html: `<div class="form">
        ${F.row(F.text('name', 'Nombre', p ? p.name : '', { req: true }), F.select('pieceType', 'Tipo', PIECE_TYPES.map(t => [t, t]), p ? p.pieceType : 'Anillo'))}
        ${fromShop ? `${F.row3(F.select('metal', 'Metal', [['', '—'], ...METALS], p ? p.metal : 'oro'), F.num('purity', 'Pureza (milésimas)', p && p.purity ? Math.round(p.purity * 1000) : '', { ph: '750' }), F.text('color', 'Color', p ? p.color : ''))}
        ${F.row3(F.num('totalWeight', 'Peso total', p ? p.totalWeight : '', { unit: 'g', step: '0.001' }), F.num('metalWeight', 'Peso del metal', p ? p.metalWeight : '', { unit: 'g', step: '0.001' }), F.text('stonesText', 'Piedras', p ? p.stonesText : '', { ph: 'Ej: 1 diamante 0.30 ct' }))}
        ${F.row3(F.money('cost', 'Costo', p ? p.cost : ''), F.text('supplier', 'Proveedor', p ? p.supplier : '', { list: 'dlSup2' }), F.text('size', 'Medida', p ? p.size : ''))}${datalist('dlSup2', suppliers())}` : F.text('size', 'Medida', p.size)}
        ${F.row(F.money('price', 'Precio de venta', p ? p.price : ''), editing ? '' : F.select('location', 'Ubicación', locOpts(), INV.settings.locations.includes('Vitrina') ? 'Vitrina' : ''))}
        ${F.photos('Fotos de la joya')}
        ${F.area('notes', 'Notas', p ? p.notes : '')}</div>`,
      actions: ['|', { label: 'Cancelar', onClick: s => s.close() }, { label: editing ? 'Guardar' : 'Dar de alta', cls: 'btn-gold', onClick: async s => {
        if (!s.val('name')) throw new Error('Escribe el nombre de la joya');
        const body = { name: s.val('name'), pieceType: s.val('pieceType'), size: s.val('size'), price: num(s.val('price')), notes: s.val('notes'), photos: s.getPhotos('photos') };
        if (fromShop) Object.assign(body, { metal: s.val('metal'), purity: num(s.val('purity')), color: s.val('color'), totalWeight: num(s.val('totalWeight')), metalWeight: num(s.val('metalWeight') || s.val('totalWeight')), stonesText: s.val('stonesText'), cost: num(s.val('cost')), supplier: s.val('supplier') });
        if (!editing) body.location = s.val('location');
        const r = await act(editing ? 'PUT' : 'POST', editing ? `/pieces/${p.id}` : '/pieces', body);
        s.close(); toast(editing ? 'Guardado ✓' : `Joya ${r.result.code} dada de alta ✓`); refresh(); pieceDetail(r.result);
      } }],
    });
    s.getPhotos = P.mountImages(s.body, { photos: p ? p.photos : [] });
  }

  /* ===== Movimientos (kardex) ===== */
  let mvF = { type: '', month: '', q: '' };
  function movesTable(list, compact) {
    if (!list.length) return '<p class="hint">Sin movimientos.</p>';
    return `<div class="tbl-wrap"><table class="tbl moves ${compact ? 'compact' : ''}"><thead><tr><th>Fecha</th><th>Movimiento</th><th>Detalle</th><th class="r">Cantidad</th><th class="r">Costo</th><th>Quién</th></tr></thead><tbody>
      ${list.map(m => { const t = MOVE[m.type] || [m.type, '']; return `<tr ${m.lotId ? `data-mlot="${m.lotId}"` : m.pieceId ? `data-mpiece="${m.pieceId}"` : m.orderId ? `data-mord="${m.orderId}"` : ''} class="${m.lotId || m.pieceId || m.orderId ? 'click' : ''}">
        <td data-l="Fecha">${dtt(m.at)}</td><td data-l="Movimiento"><span class="mv ${t[1]}">${t[0]}</span></td>
        <td data-l="Detalle"><b class="code">${esc(m.lotCode || m.pieceCode || m.ref || '')}</b> ${esc(m.label || '')}${m.ref && (m.lotCode || m.pieceCode) ? ` · ${esc(m.ref)}` : ''}${m.note ? `<small class="block">${esc(m.note)}</small>` : ''}</td>
        <td data-l="Cantidad" class="r ${m.qty < 0 ? 'bad' : m.qty > 0 ? 'good' : ''}">${m.qty ? (m.qty > 0 ? '+' : '') + qtyTxt(m.qty, m.unit) : '—'}${m.fine ? `<small class="block">fino ${m.fine > 0 ? '+' : ''}${g(m.fine)}</small>` : ''}</td>
        <td data-l="Costo" class="r">${m.cost ? money(m.cost) : '—'}</td><td data-l="Quién">${esc(m.by || '—')}</td></tr>`; }).join('')}
      </tbody></table></div>`;
  }
  function bindMoveRows(root = $('#content')) {
    root.querySelectorAll('[data-mlot]').forEach(r => (r.onclick = () => lotDetail(lot(r.dataset.mlot))));
    root.querySelectorAll('[data-mpiece]').forEach(r => (r.onclick = () => pieceDetail(INV.pieces.find(p => p.id === r.dataset.mpiece))));
    root.querySelectorAll('[data-mord]').forEach(r => (r.onclick = () => orderDetail(INV.orders.find(o => o.id === r.dataset.mord))));
  }
  view('inv-moves', 'Movimientos', () => {
    P.topButton('Exportar Excel', exportCsv, 'btn-ghost', '⇩');
    const months = [...new Set(INV.moves.map(m => monthKey(m.at)))];
    const q = mvF.q.toLowerCase();
    const list = filteredMoves(q);
    $('#content').innerHTML = `
      <div class="list-tools">
        <select id="mt"><option value="">Todos los movimientos</option>${Object.entries(MOVE).map(([k, [l]]) => `<option value="${k}" ${mvF.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <select id="mm"><option value="">Todas las fechas</option>${months.map(m => `<option value="${m}" ${mvF.month === m ? 'selected' : ''}>${new Date(m + '-15').toLocaleDateString('es', { month: 'long', year: 'numeric' })}</option>`).join('')}</select>
        <input type="search" id="mq" placeholder="Buscar código, persona, nota…" value="${esc(mvF.q)}">
      </div>
      <p class="hint" style="margin-bottom:10px">${list.length} movimientos${list.length > 300 ? ' (se muestran los 300 más recientes; exporta para ver todos)' : ''}. Toca uno para ver el detalle.</p>
      <div class="panel flush">${movesTable(list.slice(0, 300))}</div>`;
    $('#mt').onchange = e => { mvF.type = e.target.value; refresh(); };
    $('#mm').onchange = e => { mvF.month = e.target.value; refresh(); };
    $('#mq').oninput = e => { mvF.q = e.target.value; const pos = e.target.selectionStart; refresh(); setTimeout(() => { const i = $('#mq'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }, 30); };
    bindMoveRows();
  });
  const filteredMoves = q => INV.moves.filter(m => (!mvF.type || m.type === mvF.type) && (!mvF.month || monthKey(m.at) === mvF.month) &&
    (!q || [m.lotCode, m.pieceCode, m.ref, m.label, m.note, m.by].join(' ').toLowerCase().includes(q)));
  function exportCsv() {
    const rows = [['Fecha', 'Movimiento', 'Código', 'Descripción', 'Referencia', 'Cantidad', 'Unidad', 'Metal fino (g)', 'Costo', 'Quién', 'Nota']];
    filteredMoves(mvF.q.toLowerCase()).forEach(m => rows.push([new Date(m.at).toLocaleString('es'), (MOVE[m.type] || [m.type])[0], m.lotCode || m.pieceCode || '', m.label || '', m.ref || '', String(m.qty ?? '').replace('.', ','), m.unit || '', String(m.fine ?? '').replace('.', ','), String(m.cost ?? '').replace('.', ','), m.by || '', m.note || '']));
    const csv = '﻿' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `movimientos-${P.today()}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ===== Precios y ajustes ===== */
  view('inv-settings', 'Precios y ajustes', () => {
    const st = INV.settings;
    $('#content').innerHTML = `<form class="panel" id="invSet"><div class="form">
      <h3 class="group-title">Precio del metal hoy (por gramo de metal puro)</h3>
      <p class="hint">Con esto se calcula el valor de tu inventario. El precio de cada pureza se saca solo: oro 18k = precio del oro puro × 0.750.</p>
      ${F.row(F.money('oro', 'Oro puro (24k) por gramo', st.prices.oro || ''), F.money('plata', 'Plata pura por gramo', st.prices.plata || ''))}
      ${F.row(F.money('platino', 'Platino por gramo', st.prices.platino || ''), F.money('paladio', 'Paladio por gramo', st.prices.paladio || ''))}
      <div class="calc" data-calc></div>
      <h3 class="group-title">Control de merma</h3>
      ${F.num('lossAlert', 'Avisarme si la merma de una orden pasa de', st.lossAlert, { unit: '%', hint: 'Cada orden puede tener su propio límite.' })}
      <h3 class="group-title">Ubicaciones</h3>
      ${F.area('locations', 'Una por línea', st.locations.join('\n'), 'Caja fuerte\nVitrina\nBodega\nTaller')}
      <h3 class="group-title">Personas del equipo</h3>
      ${F.area('people', 'Una por línea (artesanos, vendedores…)', st.people.join('\n'), 'Ana\nLuis (orfebre)')}
    </div><div class="save-bar"><button class="btn btn-primary">Guardar</button></div></form>`;
    const f = $('#invSet');
    const calc = () => {
      const o = num(f.oro.value), pl = num(f.plata.value);
      f.querySelector('[data-calc]').innerHTML = o || pl ? `${o ? `Oro 18k: <b>${money(o * 0.75)}</b>/g · 14k: <b>${money(o * 0.585)}</b>/g · 10k: <b>${money(o * 0.417)}</b>/g` : ''}${pl ? `${o ? '<br>' : ''}Plata 925: <b>${money(pl * 0.925)}</b>/g` : ''}` : '';
    };
    f.addEventListener('input', calc); calc();
    f.onsubmit = async e => {
      e.preventDefault();
      const b = f.querySelector('.save-bar button'); b.disabled = true;
      try {
        await act('PUT', '/settings', { prices: { oro: num(f.oro.value), plata: num(f.plata.value), platino: num(f.platino.value), paladio: num(f.paladio.value) }, lossAlert: num(f.lossAlert.value), locations: f.locations.value, people: f.people.value });
        toast('Guardado ✓');
      } catch (err) { toast(err.message, true); }
      b.disabled = false;
    };
  });

  /* ---------- Etiquetas con código de barras (Code 128) ---------- */
  const C128 = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ');
  function barcode(text, h = 40) {
    const vals = [104]; for (const ch of text) { const c = ch.charCodeAt(0); vals.push(c >= 32 && c <= 126 ? c - 32 : 0); }
    vals.push(vals.reduce((s, v, i) => s + v * (i || 1), 0) % 103, 106);
    let x = 10, bars = '';
    vals.forEach(v => [...C128[v]].forEach((w, i) => { if (i % 2 === 0) bars += `<rect x="${x}" y="0" width="${w}" height="${h}"/>`; x += +w; }));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x + 10} ${h}" preserveAspectRatio="none">${bars}</svg>`;
  }
  const labelOfLot = l => ({ code: l.code, title: l.name, lines: [lotLine(l), l.kind === 'metal' ? `${g(l.qtyIn)} · ${dt(l.date)}` : `${qtyTxt(l.qtyIn, l.unit)}${l.ct ? ' · ' + nf(l.ct, 3) + ' ct' : ''} · ${dt(l.date)}`, l.supplier] });
  const labelOfPiece = p => ({ code: p.code, title: p.name, lines: [[cap(p.metal), purityName(p.metal, p.purity)].filter(Boolean).join(' '), p.totalWeight ? g(p.totalWeight) : '', p.price ? money(p.price) : ''] });
  function printWin(title, body, css) {
    const w = window.open('', '_blank');
    if (!w) return toast('Permite las ventanas emergentes para imprimir', true);
    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:Arial,Helvetica,sans-serif;margin:0;color:#111}${css}</style></head><body>${body}<script>setTimeout(()=>print(),300)<\/script></body></html>`);
    w.document.close();
  }
  function printLabels(labels) {
    printWin('Etiquetas', labels.map(l => `<div class="lb"><div class="b">${esc(P.D.settings.storeName || 'PAVELIA')}</div><div class="t">${esc(l.title)}</div>${l.lines.filter(Boolean).map(x => `<div class="s">${esc(x)}</div>`).join('')}<div class="bc">${barcode(l.code)}</div><div class="c">${esc(l.code)}</div></div>`).join(''),
      `@page{size:50mm 30mm;margin:0}.lb{width:50mm;height:30mm;box-sizing:border-box;padding:1.5mm 2.5mm;page-break-after:always;overflow:hidden}.b{font-size:6pt;letter-spacing:.2em}.t{font-size:8pt;font-weight:bold;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.s{font-size:6.5pt;white-space:nowrap;overflow:hidden}.bc svg{width:100%;height:8mm;display:block;margin-top:.8mm}.c{font-size:7pt;text-align:center;font-weight:bold;letter-spacing:.1em}`);
  }
  function printOrder(o) {
    const net = netOf(o);
    printWin(`Orden ${o.code}`, `<div class="pg"><div class="hd"><div><div class="b">${esc(P.D.settings.storeName || 'PAVELIA')}</div><h1>Orden de taller ${esc(o.code)}</h1></div><div class="bc">${barcode(o.code, 50)}<div class="c">${esc(o.code)}</div></div></div>
      <table class="kv"><tr><th>Joya</th><td>${esc(o.name)} (${esc(o.pieceType || '')})</td><th>Medida</th><td>${esc(o.size || '—')}</td></tr>
      <tr><th>Artesano</th><td>${esc(o.artisan || '—')}</td><th>Entrega</th><td>${o.due ? P.fmtDate(o.due) : '—'}</td></tr>
      <tr><th>Cliente</th><td>${esc(o.client || '—')}</td><th>Creada</th><td>${dtt(o.createdAt)}</td></tr></table>
      ${o.notes ? `<p class="nt">${esc(o.notes).replace(/\n/g, '<br>')}</p>` : ''}
      <h2>Material entregado</h2><table class="t"><tr><th>Lote</th><th>Material</th><th>Entregado</th><th>Devuelto</th><th>Neto</th></tr>
      ${net.map(n => `<tr><td>${esc(n.lot ? n.lot.code : '')}</td><td>${esc(n.lot ? n.lot.name + ' · ' + lotLine(n.lot) : '')}</td><td>${qtyTxt(n.given, n.lot && n.lot.unit)}</td><td>${n.back ? qtyTxt(n.back, n.lot && n.lot.unit) : ''}</td><td><b>${qtyTxt(n.qty, n.lot && n.lot.unit)}</b></td></tr>`).join('')}</table>
      <h2>Pesajes</h2><table class="t"><tr><th>Etapa</th><th>Peso</th><th>Fecha</th><th>Firma</th></tr>
      ${(o.weighings || []).map(w => `<tr><td>${esc(w.stage)}</td><td>${g(w.weight)}</td><td>${dtt(w.at)}</td><td>${esc(w.by || '')}</td></tr>`).join('')}
      ${STAGES.slice(0, 5).map(s => `<tr><td>${s}</td><td></td><td></td><td></td></tr>`).join('')}</table>
      ${o.result ? `<h2>Cierre</h2><table class="kv"><tr><th>Peso final</th><td>${g(o.result.totalWeight)}</td><th>Merma</th><td>${g(o.result.lossW)} (${nf(o.result.lossPct)}%)</td></tr><tr><th>Recuperado</th><td>${g(o.result.scrapW)}</td><th>Joya</th><td>${esc(o.result.pieceCode)}</td></tr></table>` : ''}
      <div class="sg"><div>Entregó</div><div>Recibió</div></div></div>`,
      `@page{size:A4;margin:14mm}.hd{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:8px}.b{letter-spacing:.3em;font-size:10pt}h1{font-size:18pt;margin:4px 0}h2{font-size:12pt;margin:18px 0 6px}.bc{width:60mm}.bc svg{width:100%;height:14mm}.c{text-align:center;font-weight:bold}table{width:100%;border-collapse:collapse;font-size:10pt}.t th,.t td{border:1px solid #999;padding:5px 6px;text-align:left}.t td{height:16px}.kv th{text-align:left;color:#555;font-weight:normal;padding:4px 6px;width:15%}.kv td{padding:4px 6px;border-bottom:1px solid #ddd}.nt{background:#f4f4f4;padding:8px;font-size:10pt}.sg{display:flex;gap:40px;margin-top:50px}.sg div{flex:1;border-top:1px solid #111;padding-top:4px;text-align:center;font-size:10pt}`);
  }

  // Botón "Crear orden de taller" desde una solicitud de Joya a medida
  P.newOrderFromRequest = async id => { await load(); newOrder(id); };
})();
