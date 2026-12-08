/**
 * PAVELIA — Inventario y taller.
 * Materia prima por lotes (metal por peso y pureza, piedras por pieza y quilates, insumos),
 * órdenes de taller con entregas, devoluciones, pesajes y merma,
 * joyas terminadas con trazabilidad completa (qué lotes, cuánto, cuándo y quién),
 * fundiciones/aleaciones, ajustes, conteos y un registro (kardex) de cada movimiento.
 * Todo se guarda en un archivo privado con control de versiones.
 */
const crypto = require('crypto');

const r3 = n => Math.round((Number(n) || 0) * 1000) / 1000;
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const num = (v, def = 0) => { const n = Number(v); return Number.isFinite(n) ? n : def; };
const str = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const newId = () => crypto.randomBytes(6).toString('hex');
const nowIso = () => new Date().toISOString();
const fail = msg => Object.assign(new Error(msg), { status: 400, public: true });

const KINDS = ['metal', 'piedra', 'insumo'];
const METALS = ['oro', 'plata', 'platino', 'paladio', 'otro'];
const UNITS = ['g', 'pz', 'ct', 'cm', 'm'];
const PIECE_STATUS = ['disponible', 'apartada', 'vendida', 'consignacion', 'reparacion', 'baja'];
const ADJUST_REASONS = ['Conteo físico', 'Merma', 'Robo o pérdida', 'Error de registro', 'Devolución a proveedor', 'Otro'];

function emptyDoc() {
  return {
    v: 1,
    seq: { L: 0, J: 0, OP: 0, F: 0 },
    lots: [], pieces: [], orders: [], moves: [],
    settings: {
      prices: { oro: 0, plata: 0, platino: 0, paladio: 0 },
      lossAlert: 5,
      locations: ['Caja fuerte', 'Vitrina', 'Bodega', 'Taller'],
      people: [],
    },
  };
}
function normalize(doc) {
  const d = { ...emptyDoc(), ...(doc || {}) };
  d.seq = { ...emptyDoc().seq, ...(d.seq || {}) };
  d.settings = { ...emptyDoc().settings, ...(d.settings || {}) };
  d.settings.prices = { ...emptyDoc().settings.prices, ...(d.settings.prices || {}) };
  for (const k of ['lots', 'pieces', 'orders', 'moves']) if (!Array.isArray(d[k])) d[k] = [];
  return d;
}
const code = (doc, prefix) => `${prefix}-${String(++doc.seq[prefix]).padStart(4, '0')}`;
const photos = v => (Array.isArray(v) ? v : []).filter(u => typeof u === 'string' && /^(https:\/\/|\/api\/foto\/|\/uploads\/)/.test(u)).slice(0, 12);
const fineOf = (lot, qty) => (lot.kind === 'metal' ? r3(qty * (lot.purity || 0)) : 0);
const unitCost = lot => (lot.qtyIn > 0 ? lot.cost / lot.qtyIn : 0);
const ctPer = lot => (lot.kind === 'piedra' && lot.qtyIn > 0 && lot.unit === 'pz' ? (lot.ct || 0) / lot.qtyIn : 0);

function findLot(doc, id) {
  const lot = doc.lots.find(l => l.id === id);
  if (!lot) throw fail('No se encontró ese lote de materia prima');
  return lot;
}
function move(doc, m) {
  const entry = { id: newId(), at: nowIso(), ...m };
  for (const k of ['qty', 'fine', 'ct']) if (entry[k] !== undefined) entry[k] = r3(entry[k]);
  if (entry.cost !== undefined) entry.cost = r2(entry.cost);
  doc.moves.unshift(entry);
  if (doc.moves.length > 20000) doc.moves.length = 20000;
  return entry;
}
function setQty(lot, qty) {
  lot.qty = r3(qty);
  if (lot.qty < -0.0005) throw fail(`No hay suficiente en el lote ${lot.code}: disponible ${r3(lot.qty - 0)} ${lot.unit}`);
  if (lot.qty < 0) lot.qty = 0;
  lot.status = lot.qty <= 0.0005 ? 'agotado' : 'activo';
}
function lotLabel(l) {
  if (l.kind === 'metal') return `${l.name}${l.purity ? ` (${(l.purity * 1000).toFixed(0)})` : ''}`;
  return l.name;
}

/* ---------- Lotes (materia prima) ---------- */
function lotFields(b, lot = {}) {
  const kind = KINDS.includes(b.kind) ? b.kind : lot.kind || 'metal';
  const out = {
    kind,
    name: str(b.name ?? lot.name, 120),
    supplier: str(b.supplier ?? lot.supplier, 120),
    invoice: str(b.invoice ?? lot.invoice, 80),
    date: /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : lot.date || nowIso().slice(0, 10),
    location: str(b.location ?? lot.location, 80),
    notes: str(b.notes ?? lot.notes, 2000),
    photos: b.photos !== undefined ? photos(b.photos) : lot.photos || [],
    minStock: b.minStock !== undefined ? Math.max(0, num(b.minStock)) : lot.minStock || 0,
  };
  if (kind === 'metal') {
    out.metal = METALS.includes(b.metal) ? b.metal : lot.metal || 'oro';
    out.color = str(b.color ?? lot.color, 30);
    out.form = str(b.form ?? lot.form, 40);
    let purity = num(b.purity ?? lot.purity, NaN);
    if (purity > 1) purity = purity / 1000; // 750 → 0.750
    if (!(purity > 0 && purity <= 1)) throw fail('Indica la pureza del metal (ej: 18k = 750, plata = 925)');
    out.purity = r3(purity);
    out.unit = 'g';
  } else if (kind === 'piedra') {
    out.stone = {
      type: str(b.stoneType ?? (lot.stone || {}).type, 60),
      cut: str(b.cut ?? (lot.stone || {}).cut, 60),
      color: str(b.stoneColor ?? (lot.stone || {}).color, 40),
      clarity: str(b.clarity ?? (lot.stone || {}).clarity, 40),
      size: str(b.size ?? (lot.stone || {}).size, 40),
      cert: str(b.cert ?? (lot.stone || {}).cert, 80),
    };
    out.unit = ['pz', 'ct'].includes(b.unit) ? b.unit : lot.unit || 'pz';
  } else {
    out.unit = UNITS.includes(b.unit) ? b.unit : lot.unit || 'pz';
  }
  if (!out.name) {
    if (kind === 'metal') out.name = `${out.metal[0].toUpperCase() + out.metal.slice(1)} ${out.color || ''} ${out.form || ''}`.replace(/\s+/g, ' ').trim();
    else if (kind === 'piedra') out.name = [out.stone.type, out.stone.cut, out.stone.size].filter(Boolean).join(' ');
  }
  if (!out.name) throw fail('Escribe un nombre para el material');
  return out;
}

function createLot(doc, b, by, origin = 'compra', ref = '') {
  const f = lotFields(b);
  const qty = r3(num(b.qty));
  if (!(qty > 0)) throw fail(f.kind === 'metal' ? 'Indica el peso en gramos' : 'Indica la cantidad');
  const cost = Math.max(0, r2(b.cost !== undefined && b.cost !== '' ? num(b.cost) : num(b.unitCost) * qty));
  const lot = {
    id: newId(), code: code(doc, 'L'), ...f,
    qtyIn: qty, qty, cost, origin, ref,
    ct: f.kind === 'piedra' ? r3(f.unit === 'ct' ? qty : num(b.ct)) : 0,
    status: 'activo', createdAt: nowIso(), by: str(by, 60),
  };
  doc.lots.unshift(lot);
  move(doc, {
    type: origin, lotId: lot.id, lotCode: lot.code, label: lotLabel(lot), qty, unit: lot.unit,
    fine: fineOf(lot, qty), ct: lot.ct || undefined, cost, by: lot.by, ref,
    note: origin === 'compra' ? [lot.supplier && `Proveedor: ${lot.supplier}`, lot.invoice && `Factura ${lot.invoice}`].filter(Boolean).join(' · ') : str(b.note, 300),
  });
  return lot;
}

/* ---------- Órdenes de taller ---------- */
function netByLot(order) {
  const map = new Map();
  const add = (e, sign) => {
    const cur = map.get(e.lotId) || { lotId: e.lotId, qty: 0, ct: 0, cost: 0, fine: 0 };
    cur.qty = r3(cur.qty + sign * e.qty); cur.ct = r3(cur.ct + sign * (e.ct || 0));
    cur.cost = r2(cur.cost + sign * e.cost); cur.fine = r3(cur.fine + sign * (e.fine || 0));
    map.set(e.lotId, cur);
  };
  (order.issues || []).forEach(e => add(e, 1));
  (order.returns || []).forEach(e => add(e, -1));
  return [...map.values()].filter(x => x.qty > 0.0005);
}
function findOrder(doc, id, open = true) {
  const o = doc.orders.find(x => x.id === id);
  if (!o) throw fail('No se encontró la orden');
  if (open && o.status !== 'abierta') throw fail(`La orden ${o.code} ya está ${o.status}`);
  return o;
}
function issue(doc, order, lot, qty, b, by) {
  qty = r3(qty);
  if (!(qty > 0)) throw fail('Indica cuánto se entrega');
  if (lot.status === 'agotado' || lot.qty < qty - 0.0005) throw fail(`El lote ${lot.code} solo tiene ${lot.qty} ${lot.unit} disponibles`);
  const cost = r2(qty * unitCost(lot));
  const ct = r3(qty * ctPer(lot));
  setQty(lot, lot.qty - qty);
  const e = { id: newId(), at: nowIso(), lotId: lot.id, qty, ct, cost, fine: fineOf(lot, qty), stage: str(b.stage, 60), by: str(by, 60), note: str(b.note, 300) };
  order.issues.push(e);
  move(doc, { type: 'salida_taller', lotId: lot.id, lotCode: lot.code, label: lotLabel(lot), orderId: order.id, ref: order.code, qty: -qty, unit: lot.unit, fine: -e.fine, ct: ct ? -ct : undefined, cost: -cost, by: e.by, note: [e.stage, e.note].filter(Boolean).join(' · ') });
  return e;
}
function giveBack(doc, order, lot, qty, by, note) {
  qty = r3(qty);
  const net = netByLot(order).find(x => x.lotId === lot.id);
  if (!net) throw fail(`No hay material del lote ${lot.code} en esta orden`);
  if (!(qty > 0) || qty > net.qty + 0.0005) throw fail(`Puedes devolver máximo ${net.qty} ${lot.unit} del lote ${lot.code}`);
  const cost = r2(net.cost * qty / net.qty);
  const ct = r3(net.ct * qty / net.qty);
  const fine = fineOf(lot, qty);
  setQty(lot, lot.qty + qty);
  order.returns.push({ id: newId(), at: nowIso(), lotId: lot.id, qty, ct, cost, fine, by: str(by, 60), note: str(note, 300) });
  move(doc, { type: 'devolucion', lotId: lot.id, lotCode: lot.code, label: lotLabel(lot), orderId: order.id, ref: order.code, qty, unit: lot.unit, fine, ct: ct || undefined, cost, by: str(by, 60), note: str(note, 300) });
}

function finishOrder(doc, order, b, by) {
  const net = netByLot(order);
  if (!net.length) throw fail('Esta orden no tiene material entregado. Registra primero qué materiales se usaron.');
  const lots = net.map(n => ({ ...n, lot: findLot(doc, n.lotId) }));
  const metal = lots.filter(x => x.lot.kind === 'metal');
  const stones = lots.filter(x => x.lot.kind === 'piedra');
  const issuedW = r3(metal.reduce((s, x) => s + x.qty, 0));
  const issuedFine = r3(metal.reduce((s, x) => s + x.fine, 0));
  const metalCost = r2(metal.reduce((s, x) => s + x.cost, 0));
  const stonesCt = r3(stones.reduce((s, x) => s + (x.ct || (x.lot.unit === 'ct' ? x.qty : 0)), 0));

  const totalWeight = r3(num(b.totalWeight));
  let metalWeight = b.metalWeight !== undefined && b.metalWeight !== '' ? r3(num(b.metalWeight)) : r3(totalWeight - stonesCt * 0.2);
  if (metal.length && !(metalWeight > 0)) throw fail('Indica el peso final de la joya');
  if (!metal.length) metalWeight = 0;
  const avgPurity = issuedW > 0 ? issuedFine / issuedW : 0;
  let purity = num(b.purity, NaN); if (purity > 1) purity /= 1000;
  if (!(purity > 0 && purity <= 1)) purity = avgPurity;
  const scrapW = Math.max(0, r3(num(b.scrapWeight)));
  let scrapPurity = num(b.scrapPurity, NaN); if (scrapPurity > 1) scrapPurity /= 1000;
  if (!(scrapPurity > 0 && scrapPurity <= 1)) scrapPurity = avgPurity;

  const lossW = r3(issuedW - metalWeight - scrapW);
  const pieceFine = r3(metalWeight * purity), scrapFine = r3(scrapW * scrapPurity);
  const lossFine = r3(issuedFine - pieceFine - scrapFine);
  if (metal.length && lossW < -0.01) throw fail(`El metal de la joya (${metalWeight} g) más lo recuperado (${scrapW} g) pesa más que el metal entregado (${issuedW} g). Revisa los pesos o registra la entrega que falta.`);
  if (metal.length && lossFine < -0.01) throw fail('La pureza indicada da más metal fino del que se entregó. Revisa la pureza de la joya.');
  const lossPct = issuedW > 0 ? r2(lossW / issuedW * 100) : 0;
  const scrapCost = issuedFine > 0 ? r2(metalCost * scrapFine / issuedFine) : 0;
  const lossCost = issuedFine > 0 ? r2(metalCost * Math.max(0, lossFine) / issuedFine) : 0;
  const laborCost = Math.max(0, r2(num(b.laborCost)));
  const extraCost = Math.max(0, r2(num(b.extraCost)));
  const materialsCost = r2(lots.reduce((s, x) => s + x.cost, 0));
  const totalCost = r2(materialsCost - scrapCost + laborCost + extraCost);
  const who = str(by, 60);

  // Metal recuperado (limalla, sobrantes) vuelve al inventario como lote nuevo
  let scrapLot = null;
  if (scrapW > 0) {
    const base = metal[0].lot;
    scrapLot = createLot(doc, {
      kind: 'metal', metal: base.metal, color: base.color, form: 'Recuperado',
      name: `${base.metal[0].toUpperCase() + base.metal.slice(1)} recuperado ${order.code}`,
      purity: scrapPurity, qty: scrapW, cost: scrapCost, location: str(b.scrapLocation || base.location, 80),
      note: `Sobrante/limalla de ${order.code}`,
    }, who, 'recuperacion', order.code);
  }
  if (metal.length && Math.abs(lossW) > 0.0005) {
    move(doc, { type: 'merma', orderId: order.id, ref: order.code, label: `Merma ${order.name}`, qty: -lossW, unit: 'g', fine: -lossFine, cost: -lossCost, by: who, note: `${lossPct}% del metal entregado` });
  }

  const metalNames = [...new Set(metal.map(x => x.lot.metal))];
  const piece = {
    id: newId(), code: code(doc, 'J'),
    name: str(b.name || order.name, 120), pieceType: str(b.pieceType || order.pieceType, 40),
    metal: metalNames.join(' / '), color: str(b.color || (metal[0] && metal[0].lot.color), 30),
    purity: r3(purity), metalWeight, totalWeight: totalWeight || metalWeight,
    stonesCt, stones: stones.map(x => ({ lotId: x.lot.id, code: x.lot.code, name: x.lot.name, qty: x.qty, unit: x.lot.unit, ct: x.ct })),
    components: lots.map(x => ({
      lotId: x.lot.id, code: x.lot.code, name: lotLabel(x.lot), kind: x.lot.kind, qty: x.qty, unit: x.lot.unit,
      fine: x.fine, ct: x.ct, cost: x.cost, lotDate: x.lot.date, supplier: x.lot.supplier, origin: x.lot.origin,
    })),
    cost: totalCost, laborCost, extraCost, price: Math.max(0, r2(num(b.price))),
    location: str(b.location, 80), status: 'disponible', photos: photos(b.photos).length ? photos(b.photos) : order.photos || [],
    orderId: order.id, orderCode: order.code, requestId: order.requestId || '', size: str(b.size || order.size, 40),
    notes: str(b.notes, 2000), createdAt: nowIso(), by: who, origin: 'taller',
  };
  doc.pieces.unshift(piece);
  order.status = 'terminada';
  order.finishedAt = nowIso();
  order.result = { pieceId: piece.id, pieceCode: piece.code, issuedW, issuedFine, metalWeight, purity: r3(purity), totalWeight: piece.totalWeight, scrapW, scrapPurity: r3(scrapPurity), scrapLotId: scrapLot && scrapLot.id, lossW, lossFine, lossPct, lossCost, materialsCost, scrapCost, laborCost, extraCost, totalCost };
  move(doc, { type: 'alta_joya', pieceId: piece.id, pieceCode: piece.code, orderId: order.id, ref: order.code, label: piece.name, qty: 1, unit: 'pz', cost: totalCost, by: who, note: `Terminada en taller${piece.location ? ' · ' + piece.location : ''}` });
  return piece;
}

/* ---------- Rutas ---------- */
function mount(admin, { store, getSecret, asyncH, getDb, saveDb, readRequests }) {
  const key = async () => 'inventory-' + crypto.createHmac('sha256', await getSecret()).update('inventory').digest('hex').slice(0, 32);
  async function load() {
    const { data, etag } = await store.readVersioned(await key());
    return { doc: normalize(data), etag };
  }
  // Cambios seguros aunque dos personas guarden al mismo tiempo
  async function update(mutate) {
    const k = await key();
    for (let attempt = 0; attempt < 8; attempt++) {
      const { doc, etag } = await load();
      const result = await mutate(doc);
      if (await store.writeVersioned(k, doc, etag)) return { doc, result };
      await new Promise(r => setTimeout(r, 60 + Math.random() * 250 * (attempt + 1)));
    }
    throw new Error('No se pudo guardar. Intenta de nuevo.');
  }
  const send = (res, doc, result) => res.json({ inv: doc, result });
  const route = (method, path, fn) => admin[method]('/inv' + path, asyncH(async (req, res) => {
    let hdr = ''; try { hdr = decodeURIComponent(req.get('x-pavelia-user') || ''); } catch {}
    const by = str((req.body && req.body.by) || hdr, 60);
    const { doc, result } = await update(doc => fn(doc, req.body || {}, req.params, by));
    send(res, doc, result);
  }));

  admin.get('/inv', asyncH(async (req, res) => send(res, (await load()).doc)));

  // Materia prima
  route('post', '/lots', (doc, b, p, by) => createLot(doc, b, by));
  route('put', '/lots/:id', (doc, b, p) => {
    const lot = findLot(doc, p.id);
    const f = lotFields({ ...b, kind: lot.kind }, lot);
    // Si nadie ha usado el lote, se puede corregir cantidad y costo de la compra
    const untouched = doc.moves.filter(m => m.lotId === lot.id).length <= 1 && lot.qty === lot.qtyIn;
    if (untouched && b.qty !== undefined) {
      const qty = r3(num(b.qty));
      if (!(qty > 0)) throw fail('La cantidad debe ser mayor que 0');
      lot.qtyIn = qty; lot.qty = qty;
      const m = doc.moves.find(x => x.lotId === lot.id);
      if (m) { m.qty = qty; m.fine = fineOf({ ...lot, ...f }, qty); }
    }
    if (untouched && (b.cost !== undefined && b.cost !== '')) {
      lot.cost = Math.max(0, r2(num(b.cost)));
      const m = doc.moves.find(x => x.lotId === lot.id); if (m) m.cost = lot.cost;
    }
    if (lot.kind === 'piedra' && untouched && b.ct !== undefined) lot.ct = r3(f.unit === 'ct' ? lot.qtyIn : num(b.ct));
    if (lot.kind === 'metal' && f.purity !== lot.purity && !untouched) throw fail('La pureza no se puede cambiar porque el lote ya tiene movimientos. Haz un ajuste o una fundición.');
    Object.assign(lot, f);
    if (lot.kind === 'metal') { const m = doc.moves.find(x => x.lotId === lot.id && x.type === lot.origin); if (m && untouched) m.fine = fineOf(lot, lot.qtyIn); }
    return lot;
  });
  route('delete', '/lots/:id', (doc, b, p) => {
    const lot = findLot(doc, p.id);
    const used = doc.moves.filter(m => m.lotId === lot.id).length > 1 || lot.qty !== lot.qtyIn;
    if (used) throw fail(`El lote ${lot.code} ya tiene movimientos y no se puede borrar. Usa "Ajustar" para corregirlo.`);
    doc.lots = doc.lots.filter(l => l !== lot);
    doc.moves = doc.moves.filter(m => m.lotId !== lot.id);
    return { ok: true };
  });
  route('post', '/lots/:id/adjust', (doc, b, p, by) => {
    const lot = findLot(doc, p.id);
    const reason = ADJUST_REASONS.includes(b.reason) ? b.reason : 'Otro';
    const note = str(b.note, 300);
    if (!note && reason === 'Otro') throw fail('Escribe el motivo del ajuste');
    const target = b.counted !== undefined && b.counted !== '' ? r3(num(b.counted)) : r3(lot.qty + num(b.delta));
    if (target < 0) throw fail('La cantidad no puede quedar negativa');
    const delta = r3(target - lot.qty);
    if (Math.abs(delta) < 0.0005) return { delta: 0 };
    const cost = r2(delta * unitCost(lot));
    setQty(lot, target);
    move(doc, { type: 'ajuste', lotId: lot.id, lotCode: lot.code, label: lotLabel(lot), qty: delta, unit: lot.unit, fine: fineOf(lot, delta), ct: lot.kind === 'piedra' ? delta * ctPer(lot) : undefined, cost, by: str(by, 60), note: `${reason}${note ? ' · ' + note : ''}` });
    return { delta };
  });
  // Conteo físico (ciego): llegan las cantidades contadas y se ajustan las diferencias
  route('post', '/count', (doc, b, p, by) => {
    const items = Array.isArray(b.items) ? b.items.slice(0, 500) : [];
    const diffs = [];
    for (const it of items) {
      if (it.counted === '' || it.counted == null) continue;
      const lot = findLot(doc, it.lotId);
      const counted = r3(num(it.counted));
      if (counted < 0) throw fail('Las cantidades contadas no pueden ser negativas');
      const delta = r3(counted - lot.qty);
      diffs.push({ lotId: lot.id, code: lot.code, name: lot.name, unit: lot.unit, expected: lot.qty, counted, delta });
      if (Math.abs(delta) >= 0.0005) {
        const cost = r2(delta * unitCost(lot));
        setQty(lot, counted);
        move(doc, { type: 'ajuste', lotId: lot.id, lotCode: lot.code, label: lotLabel(lot), qty: delta, unit: lot.unit, fine: fineOf(lot, delta), cost, by: str(by, 60), note: `Conteo físico${b.note ? ' · ' + str(b.note, 200) : ''}` });
      }
    }
    if (!diffs.length) throw fail('No escribiste ninguna cantidad contada');
    return { diffs };
  });

  // Fundición / aleación / refinado: varios lotes entran, sale un lote nuevo
  route('post', '/melt', (doc, b, p, by) => {
    const inputs = (Array.isArray(b.inputs) ? b.inputs : []).filter(i => num(i.qty) > 0);
    if (!inputs.length) throw fail('Agrega los materiales que entran a la fundición');
    let inW = 0, inFine = 0, inCost = 0;
    const ref = code(doc, 'F');
    const used = [];
    for (const i of inputs) {
      const lot = findLot(doc, i.lotId);
      if (lot.unit !== 'g') throw fail(`El lote ${lot.code} no se mide en gramos`);
      const qty = r3(num(i.qty));
      if (lot.qty < qty - 0.0005) throw fail(`El lote ${lot.code} solo tiene ${lot.qty} g`);
      const cost = r2(qty * unitCost(lot));
      setQty(lot, lot.qty - qty);
      inW += qty; inFine += fineOf(lot, qty); inCost += cost;
      used.push({ lotId: lot.id, code: lot.code, name: lotLabel(lot), qty, fine: fineOf(lot, qty), cost });
      move(doc, { type: 'fundicion_salida', lotId: lot.id, lotCode: lot.code, label: lotLabel(lot), ref, qty: -qty, unit: 'g', fine: -fineOf(lot, qty), cost: -cost, by: str(by, 60), note: 'Entra a fundición' });
    }
    const outW = r3(num(b.weight));
    let purity = num(b.purity, NaN); if (purity > 1) purity /= 1000;
    if (!(outW > 0)) throw fail('Indica el peso que salió de la fundición');
    if (!(purity > 0 && purity <= 1)) throw fail('Indica la pureza del metal resultante');
    if (outW > inW + 0.01) throw fail(`Salió más peso (${outW} g) del que entró (${r3(inW)} g). Revisa los pesos.`);
    if (outW * purity > inFine + 0.01) throw fail(`Con esa pureza saldría más metal fino (${r3(outW * purity)} g) del que entró (${r3(inFine)} g). Revisa la pureza.`);
    const lot = createLot(doc, { ...b, kind: 'metal', qty: outW, purity, cost: inCost, form: b.form || 'Fundido', note: `Fundición ${ref}: ${used.map(u => u.code).join(', ')}` }, by, 'fundicion', ref);
    lot.sources = used;
    const lossW = r3(inW - outW), lossFine = r3(inFine - outW * purity);
    if (lossW > 0.0005) move(doc, { type: 'merma', ref, label: `Merma fundición ${ref}`, qty: -lossW, unit: 'g', fine: -lossFine, cost: 0, by: str(by, 60), note: `${r2(lossW / inW * 100)}% del metal fundido` });
    lot.meltLoss = { inW: r3(inW), inFine: r3(inFine), lossW, lossFine, lossPct: r2(lossW / inW * 100) };
    return lot;
  });

  // Órdenes de taller
  route('post', '/orders', (doc, b, p, by) => {
    const name = str(b.name, 120);
    if (!name) throw fail('Escribe qué joya se va a fabricar');
    const order = {
      id: newId(), code: code(doc, 'OP'), name, pieceType: str(b.pieceType, 40), size: str(b.size, 40),
      artisan: str(b.artisan, 60), due: /^\d{4}-\d{2}-\d{2}$/.test(b.due || '') ? b.due : '',
      requestId: str(b.requestId, 40), client: str(b.client, 120), expectedLoss: b.expectedLoss !== undefined && b.expectedLoss !== '' ? r2(num(b.expectedLoss)) : null,
      notes: str(b.notes, 2000), photos: photos(b.photos), status: 'abierta', createdAt: nowIso(), by: str(by, 60),
      issues: [], returns: [], weighings: [],
    };
    doc.orders.unshift(order);
    for (const it of Array.isArray(b.issues) ? b.issues : []) if (num(it.qty) > 0) issue(doc, order, findLot(doc, it.lotId), num(it.qty), it, by);
    return order;
  });
  route('put', '/orders/:id', (doc, b, p) => {
    const o = findOrder(doc, p.id, false);
    for (const k of ['name', 'pieceType', 'size', 'artisan', 'client']) if (b[k] !== undefined) o[k] = str(b[k], 120);
    if (b.notes !== undefined) o.notes = str(b.notes, 2000);
    if (b.due !== undefined) o.due = /^\d{4}-\d{2}-\d{2}$/.test(b.due) ? b.due : '';
    if (b.expectedLoss !== undefined) o.expectedLoss = b.expectedLoss === '' ? null : r2(num(b.expectedLoss));
    if (b.photos !== undefined) o.photos = photos(b.photos);
    return o;
  });
  route('post', '/orders/:id/issue', (doc, b, p, by) => {
    const o = findOrder(doc, p.id);
    const list = Array.isArray(b.items) ? b.items : [b];
    for (const it of list) if (num(it.qty) > 0) issue(doc, o, findLot(doc, it.lotId), num(it.qty), { ...it, stage: it.stage || b.stage }, by);
    return o;
  });
  route('post', '/orders/:id/return', (doc, b, p, by) => {
    const o = findOrder(doc, p.id);
    giveBack(doc, o, findLot(doc, b.lotId), num(b.qty), by, b.note);
    return o;
  });
  route('post', '/orders/:id/weigh', (doc, b, p, by) => {
    const o = findOrder(doc, p.id);
    const weight = r3(num(b.weight));
    if (!(weight > 0)) throw fail('Indica el peso');
    o.weighings.push({ id: newId(), at: nowIso(), stage: str(b.stage, 60) || 'Pesaje', weight, note: str(b.note, 300), photo: photos([b.photo])[0] || '', by: str(by, 60) });
    return o;
  });
  route('post', '/orders/:id/finish', (doc, b, p, by) => finishOrder(doc, findOrder(doc, p.id), b, by));
  route('post', '/orders/:id/cancel', (doc, b, p, by) => {
    const o = findOrder(doc, p.id);
    for (const n of netByLot(o)) giveBack(doc, o, findLot(doc, n.lotId), n.qty, by, 'Orden cancelada: se devuelve todo');
    o.status = 'cancelada'; o.finishedAt = nowIso(); o.cancelReason = str(b.reason, 300);
    return o;
  });
  route('delete', '/orders/:id', (doc, b, p) => {
    const o = findOrder(doc, p.id, false);
    if ((o.issues || []).length) throw fail('Esta orden ya tiene material entregado. Cancélala para devolverlo al inventario.');
    doc.orders = doc.orders.filter(x => x !== o);
    return { ok: true };
  });

  // Joyas terminadas
  route('post', '/pieces', (doc, b, p, by) => {
    const name = str(b.name, 120);
    if (!name) throw fail('Escribe el nombre de la joya');
    let purity = num(b.purity, 0); if (purity > 1) purity /= 1000;
    const piece = {
      id: newId(), code: code(doc, 'J'), name, pieceType: str(b.pieceType, 40), metal: str(b.metal, 40), color: str(b.color, 30),
      purity: r3(purity), metalWeight: r3(num(b.metalWeight || b.totalWeight)), totalWeight: r3(num(b.totalWeight)),
      stonesCt: r3(num(b.stonesCt)), stonesText: str(b.stonesText, 200), stones: [], components: [],
      cost: Math.max(0, r2(num(b.cost))), price: Math.max(0, r2(num(b.price))), supplier: str(b.supplier, 120),
      location: str(b.location, 80), status: 'disponible', photos: photos(b.photos), size: str(b.size, 40),
      notes: str(b.notes, 2000), createdAt: nowIso(), by: str(by, 60), origin: 'compra',
    };
    doc.pieces.unshift(piece);
    move(doc, { type: 'alta_joya', pieceId: piece.id, pieceCode: piece.code, label: piece.name, qty: 1, unit: 'pz', cost: piece.cost, by: piece.by, note: `Alta directa${piece.supplier ? ' · ' + piece.supplier : ''}` });
    return piece;
  });
  route('put', '/pieces/:id', (doc, b, p, by) => {
    const piece = doc.pieces.find(x => x.id === p.id);
    if (!piece) throw fail('No se encontró la joya');
    for (const k of ['name', 'pieceType', 'size', 'color', 'stonesText']) if (b[k] !== undefined) piece[k] = str(b[k], 120);
    if (b.notes !== undefined) piece.notes = str(b.notes, 2000);
    if (b.price !== undefined) piece.price = Math.max(0, r2(num(b.price)));
    if (b.photos !== undefined) piece.photos = photos(b.photos);
    if (piece.origin === 'compra') {
      if (b.cost !== undefined) piece.cost = Math.max(0, r2(num(b.cost)));
      if (b.totalWeight !== undefined) piece.totalWeight = r3(num(b.totalWeight));
      if (b.metalWeight !== undefined) piece.metalWeight = r3(num(b.metalWeight));
      if (b.metal !== undefined) piece.metal = str(b.metal, 40);
      if (b.purity !== undefined) { let pu = num(b.purity, 0); if (pu > 1) pu /= 1000; piece.purity = r3(pu); }
    }
    const changes = [];
    if (b.location !== undefined && str(b.location, 80) !== piece.location) { changes.push(`${piece.location || '—'} → ${str(b.location, 80)}`); piece.location = str(b.location, 80); }
    if (PIECE_STATUS.includes(b.status) && b.status !== piece.status) {
      changes.push(`Estado: ${piece.status} → ${b.status}`);
      piece.status = b.status;
      if (b.status === 'vendida') { piece.soldAt = nowIso(); piece.soldPrice = r2(num(b.soldPrice, piece.price)); piece.soldTo = str(b.soldTo, 120); }
    }
    if (changes.length) {
      move(doc, { type: piece.status === 'vendida' && changes.some(c => c.includes('vendida')) ? 'venta' : 'traslado', pieceId: piece.id, pieceCode: piece.code, label: piece.name, qty: piece.status === 'vendida' ? -1 : 0, unit: 'pz', cost: piece.status === 'vendida' ? -piece.cost : 0, by: str(by, 60), note: changes.join(' · ') + (b.moveNote ? ' · ' + str(b.moveNote, 200) : '') });
    }
    return piece;
  });

  // Publicar una joya del inventario como producto de la tienda
  admin.post('/inv/pieces/:id/publish', asyncH(async (req, res) => {
    const { doc } = await load();
    const piece = doc.pieces.find(x => x.id === req.params.id);
    if (!piece) return res.status(404).json({ error: 'No se encontró la joya' });
    const db = await getDb({ fresh: true });
    const karat = piece.purity ? purityLabel(piece.metal, piece.purity) : '';
    const fields = {
      name: piece.name, price: piece.price || 0, images: piece.photos || [],
      material: [piece.metal && piece.metal[0].toUpperCase() + piece.metal.slice(1), karat].filter(Boolean).join(' '),
      description: [piece.stonesText, piece.stones && piece.stones.length ? 'Piedras: ' + piece.stones.map(s => s.name).join(', ') : '', piece.totalWeight ? `Peso aproximado: ${piece.totalWeight} g` : '', piece.size ? `Medida: ${piece.size}` : ''].filter(Boolean).join('. '),
      categoryId: str(req.body && req.body.categoryId, 40),
    };
    let product = piece.productId && db.products.find(x => x.id === piece.productId);
    if (product) Object.assign(product, { ...fields, available: piece.status !== 'vendida' });
    else { product = { id: newId(), ...fields, featured: false, available: piece.status !== 'vendida', visible: true, createdAt: nowIso(), invCode: piece.code }; db.products.unshift(product); }
    await saveDb(db);
    const { doc: saved } = await update(d => { const pc = d.pieces.find(x => x.id === piece.id); if (pc) pc.productId = product.id; });
    res.json({ inv: saved, product });
  }));

  route('put', '/settings', (doc, b) => {
    const s = doc.settings;
    if (b.prices) for (const m of Object.keys(s.prices)) if (b.prices[m] !== undefined) s.prices[m] = Math.max(0, r2(num(b.prices[m])));
    if (b.lossAlert !== undefined) s.lossAlert = Math.min(100, Math.max(0, r2(num(b.lossAlert, 5))));
    const list = v => [...new Set((Array.isArray(v) ? v : String(v || '').split(/[\n,]/)).map(x => str(x, 60)).filter(Boolean))].slice(0, 50);
    if (b.locations !== undefined) s.locations = list(b.locations);
    if (b.people !== undefined) s.people = list(b.people);
    return s;
  });

  return { load };
}

function purityLabel(metal, p) {
  if (!p) return '';
  if (/oro/.test(metal || '')) {
    const k = Math.round(p * 24);
    return `${k}k`;
  }
  return String(Math.round(p * 1000));
}

module.exports = { mount, ADJUST_REASONS, PIECE_STATUS };
