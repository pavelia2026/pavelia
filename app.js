/**
 * PAVELIA — aplicación (tienda + panel de administración).
 * La usan tanto server.js (tu computadora) como api/index.js (Vercel).
 */
const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const path = require('path');
const { store } = require('./storage');
const designer = require('./designer');

const DEFAULT_PASSWORD = process.env.ADMIN_PASSWORD || 'pavelia2026';
const SESSION_HOURS = 12;
const COOKIE = 'pavelia_admin';

const newId = () => crypto.randomBytes(6).toString('hex');
const asyncH = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/* ---------- Datos con caché corta ---------- */
// Agrega campos nuevos (de versiones nuevas de la página) a datos guardados antes
const SEED = require('./data/seed.json');
// Textos de ejemplo de la primera versión: si nadie los cambió, se usan los nuevos
const OLD_DEFAULTS = {
  announcement: 'Envíos a todo el país · Pregunta por nuestras promociones',
  heroTitle: 'Joyas que cuentan tu historia',
  heroSubtitle: 'Piezas delicadas, hechas para brillar contigo todos los días.',
  heroButton: 'Ver colección',
  aboutTitle: 'Sobre PAVELIA',
  footerText: 'Gracias por elegirnos.',
};
function withDefaults(db) {
  db.settings = { ...SEED.settings, ...(db.settings || {}) };
  for (const [k, v] of Object.entries(OLD_DEFAULTS)) if (db.settings[k] === v) db.settings[k] = SEED.settings[k];
  if (/^En PAVELIA creemos que una joya es más que un accesorio/.test(db.settings.aboutText || '')) db.settings.aboutText = SEED.settings.aboutText;
  for (const k of ['categories', 'products', 'promotions']) if (!Array.isArray(db[k])) db[k] = [];
  return db;
}

let dbCache = null;
async function getDb({ fresh = false } = {}) {
  if (!fresh && dbCache && Date.now() - dbCache.at < 10_000) return dbCache.db;
  const db = withDefaults(await store.readDb());
  dbCache = { db, at: Date.now() };
  return db;
}
async function saveDb(db) {
  await store.writeDb(db);
  dbCache = { db, at: Date.now() };
}

/* ---------- Contraseña y sesión ---------- */
let authCache = null;
let authLoading = null;
async function getAuth({ fresh = false } = {}) {
  if (!fresh && authCache && Date.now() - authCache.at < 60_000) return authCache.auth;
  if (!authLoading) {
    authLoading = (async () => {
      let auth = await store.readAuth();
      if (!auth || !auth.secret) {
        await store.writeAuth({ ...(auth || {}), secret: crypto.randomBytes(32).toString('hex'), version: (auth && auth.version) || 0 });
        // Si otra visita creó su clave al mismo tiempo, todas usamos la más reciente
        auth = await store.readAuth();
      }
      authCache = { auth, at: Date.now() };
      return auth;
    })().finally(() => { authLoading = null; });
  }
  return authLoading;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}
function checkPassword(auth, password) {
  password = String(password || '');
  if (!auth.passwordHash) {
    const a = Buffer.from(password), b = Buffer.from(DEFAULT_PASSWORD);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const [salt, hash] = auth.passwordHash.split(':');
  return crypto.timingSafeEqual(crypto.scryptSync(password, salt, 64), Buffer.from(hash, 'hex'));
}

const sign = (auth, value) => crypto.createHmac('sha256', auth.secret).update(value).digest('hex');
function makeToken(auth) {
  const payload = `admin.${Date.now() + SESSION_HOURS * 3600 * 1000}.${auth.version || 0}`;
  return `${payload}.${sign(auth, payload)}`;
}
function validToken(auth, token) {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 4) return false;
  const expected = sign(auth, parts.slice(0, 3).join('.'));
  if (expected.length !== parts[3].length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts[3]))) return false;
  return Number(parts[1]) > Date.now() && Number(parts[2]) === (auth.version || 0);
}
function getCookie(req, name) {
  const found = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(name + '='));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : null;
}
function setSession(req, res, value, maxAge) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie', `${COOKIE}=${value}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`);
}
const isLoggedIn = async req => validToken(await getAuth(), getCookie(req, COOKIE));

const attempts = new Map();
function tooManyAttempts(ip) {
  const list = (attempts.get(ip) || []).filter(t => Date.now() - t < 15 * 60 * 1000);
  attempts.set(ip, list);
  return list.length >= 10;
}

/* ---------- App ---------- */
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '4mb' })); // las fotos de logo del diseñador viajan aquí

// Fecha de hoy en la zona horaria de la tienda (las promociones empiezan y terminan a medianoche local)
function storeToday(tz) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'America/Bogota' }).format(new Date()); }
  catch { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date()); }
}
function promoIsLive(p, tz) {
  if (!p.active) return false;
  const today = storeToday(tz);
  return !(p.startDate && today < p.startDate) && !(p.endDate && today > p.endDate);
}

// Fotos guardadas en un almacenamiento privado
app.get('/api/foto/:name', asyncH(async (req, res) => {
  const name = req.params.name;
  if (!store.readImage || !/^[\w.-]+$/.test(name)) return res.status(404).end();
  const img = await store.readImage(name);
  if (!img) return res.status(404).end();
  res.set('Content-Type', /^image\//.test(img.contentType || '') ? img.contentType : 'application/octet-stream');
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.set('X-Content-Type-Options', 'nosniff');
  require('stream').Readable.fromWeb(img.stream).pipe(res);
}));

app.get('/api/public', asyncH(async (req, res) => {
  const db = await getDb();
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=10, stale-while-revalidate=60');
  const { customGuide, ...publicSettings } = db.settings; // las notas internas para la diseñadora no se publican
  res.json({
    settings: publicSettings,
    categories: [...db.categories].sort((a, b) => (a.order || 0) - (b.order || 0)),
    products: db.products.filter(p => p.visible !== false),
    promotions: db.promotions.filter(p => promoIsLive(p, db.settings.timezone)),
    custom: { enabled: db.settings.customEnabled !== false && designer.available() },
  });
}));

/* ---------- Joyas a medida (diseñadora con Claude) ---------- */
// Las solicitudes tienen datos de clientes: se guardan aparte, en un archivo privado
// El nombre del archivo incluye una clave secreta, así nadie puede adivinarlo
const requestsKey = async () => 'requests-' + crypto.createHmac('sha256', (await getAuth()).secret).update('requests').digest('hex').slice(0, 32);
const itemsOf = data => (Array.isArray(data) ? data : (data && data.items) || []);
async function loadRequests() {
  const { data, etag } = await store.readVersioned(await requestsKey());
  if (data) return { items: itemsOf(data), etag };
  // Solicitudes guardadas con la versión anterior
  return { items: itemsOf(await store.readPrivate('requests')), etag: null };
}
const readRequests = async () => (await loadRequests()).items;
// Guarda cambios sin perder solicitudes si dos personas escriben al mismo tiempo
async function updateRequests(mutate) {
  const key = await requestsKey();
  for (let attempt = 0; attempt < 8; attempt++) {
    const { items, etag } = await loadRequests();
    const result = mutate(items);
    if (await store.writeVersioned(key, { items: items.slice(0, 500) }, etag)) return result;
    await new Promise(r => setTimeout(r, 50 + Math.random() * 250 * (attempt + 1)));
  }
  throw new Error('No se pudo guardar. Intenta de nuevo.');
}
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter(t => now - t < windowMs);
  if (list.length >= max) return true;
  list.push(now); hits.set(key, list);
  return false;
}

app.post('/api/design/chat', asyncH(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (limited('chat:' + req.ip, 40, 3600_000)) return res.status(429).json({ error: 'Has enviado muchos mensajes. Intenta de nuevo en un rato.' });
  const db = await getDb();
  if (db.settings.customEnabled === false) return res.status(403).json({ error: 'Las joyas a medida no están disponibles por ahora.' });
  try {
    res.json(await designer.chat(db.settings, req.body && req.body.history));
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
}));

const clip = (v, n) => String(v ?? '').slice(0, n);
app.post('/api/design/request', asyncH(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (limited('req:' + req.ip, 6, 3600_000)) return res.status(429).json({ error: 'Ya enviaste varias solicitudes. Te contactaremos pronto.' });
  const b = req.body || {};
  const name = clip(b.name, 80).trim(), phone = clip(b.phone, 40).trim();
  if (!name || phone.replace(/\D/g, '').length < 7) return res.status(400).json({ error: 'Escribe tu nombre y un número de WhatsApp válido.' });
  const p = b.proposal && typeof b.proposal === 'object' ? b.proposal : null;
  let imageUrl = '';
  if (b.image && b.image.data && ['image/jpeg', 'image/png', 'image/webp'].includes(b.image.mediaType)) {
    const buf = Buffer.from(String(b.image.data), 'base64');
    if (buf.length < 3_000_000) imageUrl = await store.saveImage(buf, b.image.mediaType, { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[b.image.mediaType]);
  }
  const request = {
    id: newId(),
    createdAt: new Date().toISOString(),
    status: 'nuevo',
    name, phone,
    email: clip(b.email, 120).trim(),
    notes: clip(b.notes, 1500),
    pieceType: clip(b.pieceType, 60),
    proposal: p && {
      title: clip(p.title, 160), summary: clip(p.summary, 1200), pieceType: clip(p.pieceType, 80),
      metal: clip(p.metal, 160), size: clip(p.size, 160), stones: clip(p.stones, 300),
      engraving: clip(p.engraving, 300), finish: clip(p.finish, 160),
      details: (Array.isArray(p.details) ? p.details : []).slice(0, 12).map(x => clip(x, 300)),
      svg: designer.safeSvg(p.svg),
    },
    image: imageUrl,
    transcript: (Array.isArray(b.transcript) ? b.transcript : []).slice(-60)
      .map(m => ({ role: m && m.role === 'assistant' ? 'assistant' : 'user', text: clip(m && m.text, 2000) })),
    adminNotes: '',
  };
  await updateRequests(items => { if (!items.some(r => r.id === request.id)) items.unshift(request); });
  res.json({ ok: true, id: request.id });
}));

app.post('/api/login', asyncH(async (req, res) => {
  const ip = req.ip;
  if (tooManyAttempts(ip)) return res.status(429).json({ error: 'Demasiados intentos. Espera 15 minutos.' });
  const auth = await getAuth({ fresh: true });
  if (!checkPassword(auth, req.body && req.body.password)) {
    attempts.get(ip).push(Date.now());
    return res.status(401).json({ error: 'Contraseña incorrecta' });
  }
  attempts.delete(ip);
  setSession(req, res, makeToken(auth), SESSION_HOURS * 3600);
  res.json({ ok: true });
}));

app.post('/api/logout', (req, res) => { setSession(req, res, '', 0); res.json({ ok: true }); });

app.get('/api/me', asyncH(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ loggedIn: await isLoggedIn(req) });
}));

/* ---------- Administración ---------- */
const admin = express.Router();
admin.use(asyncH(async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  if (await isLoggedIn(req)) return next();
  res.status(401).json({ error: 'Sesión expirada. Vuelve a iniciar sesión.' });
}));

admin.get('/data', asyncH(async (req, res) => {
  const db = await getDb({ fresh: true });
  const auth = await getAuth();
  res.json({ ...db, requests: await readRequests(), usingDefaultPassword: !auth.passwordHash, designerReady: designer.available() });
}));

admin.put('/requests/:id', asyncH(async (req, res) => {
  const b = req.body || {};
  const item = await updateRequests(items => {
    const it = items.find(r => r.id === req.params.id);
    if (!it) return null;
    if (['nuevo', 'contactado', 'cotizado', 'en_produccion', 'entregado', 'cancelado'].includes(b.status)) it.status = b.status;
    if (b.adminNotes !== undefined) it.adminNotes = clip(b.adminNotes, 3000);
    return it;
  });
  if (!item) return res.status(404).json({ error: 'No encontrado' });
  res.json(item);
}));
admin.delete('/requests/:id', asyncH(async (req, res) => {
  await updateRequests(items => {
    const i = items.findIndex(r => r.id === req.params.id);
    if (i >= 0) items.splice(i, 1);
  });
  res.json({ ok: true });
}));

const FIELDS = {
  products: ['name', 'description', 'price', 'salePrice', 'categoryId', 'images', 'material', 'featured', 'available', 'visible'],
  promotions: ['title', 'description', 'image', 'badge', 'code', 'startDate', 'endDate', 'active', 'categoryId'],
  categories: ['name', 'order', 'image'],
};
function clean(collection, body) {
  const out = {};
  for (const f of FIELDS[collection]) if (body[f] !== undefined) out[f] = body[f];
  if (collection === 'products') {
    if (out.price !== undefined) out.price = Number(out.price) || 0;
    if (out.salePrice !== undefined) out.salePrice = out.salePrice === '' || out.salePrice == null ? null : Number(out.salePrice) || null;
    if (out.images !== undefined && !Array.isArray(out.images)) out.images = [];
  }
  if (collection === 'categories' && out.order !== undefined) out.order = Number(out.order) || 0;
  return out;
}

for (const collection of Object.keys(FIELDS)) {
  admin.post(`/${collection}`, asyncH(async (req, res) => {
    const db = await getDb({ fresh: true });
    const item = { id: newId(), ...clean(collection, req.body || {}), createdAt: new Date().toISOString() };
    if (collection === 'products' && !item.images) item.images = [];
    db[collection].unshift(item);
    await saveDb(db);
    res.json(item);
  }));
  admin.put(`/${collection}/:id`, asyncH(async (req, res) => {
    const db = await getDb({ fresh: true });
    const item = db[collection].find(x => x.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'No encontrado' });
    Object.assign(item, clean(collection, req.body || {}));
    await saveDb(db);
    res.json(item);
  }));
  admin.delete(`/${collection}/:id`, asyncH(async (req, res) => {
    const db = await getDb({ fresh: true });
    db[collection] = db[collection].filter(x => x.id !== req.params.id);
    if (collection === 'categories') db.products.forEach(p => { if (p.categoryId === req.params.id) p.categoryId = ''; });
    await saveDb(db);
    res.json({ ok: true });
  }));
}

admin.put('/settings', asyncH(async (req, res) => {
  const db = await getDb({ fresh: true });
  for (const k of Object.keys(db.settings)) if (req.body && req.body[k] !== undefined) db.settings[k] = req.body[k];
  await saveDb(db);
  res.json(db.settings);
}));

admin.put('/password', asyncH(async (req, res) => {
  const { current, next } = req.body || {};
  const auth = await getAuth({ fresh: true });
  if (!checkPassword(auth, current)) return res.status(400).json({ error: 'La contraseña actual no es correcta' });
  if (!next || String(next).length < 8) return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 8 caracteres' });
  const updated = { ...auth, passwordHash: hashPassword(String(next)), version: (auth.version || 0) + 1 };
  await store.writeAuth(updated);
  authCache = { auth: updated, at: Date.now() };
  setSession(req, res, makeToken(updated), SESSION_HOURS * 3600);
  res.json({ ok: true });
}));

const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 }, // Vercel acepta hasta ~4.5 MB por envío
  fileFilter: (req, file, cb) => {
    const ok = !!IMAGE_TYPES[file.mimetype];
    cb(ok ? null : new Error('Solo se permiten imágenes JPG, PNG, WEBP o GIF'), ok);
  },
});
admin.post('/upload', (req, res, next) => {
  upload.single('image')(req, res, async err => {
    if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'La imagen es demasiado pesada (máximo 4 MB)' : err.message });
    if (!req.file) return res.status(400).json({ error: 'No se recibió ninguna imagen' });
    try {
      res.json({ url: await store.saveImage(req.file.buffer, req.file.mimetype, IMAGE_TYPES[req.file.mimetype]) });
    } catch (e) { next(e); }
  });
});

require('./inventory').mount(admin, { store, asyncH, getDb, saveDb, getSecret: async () => (await getAuth()).secret });

app.use('/api/admin', admin);

app.use('/api', (req, res) => res.status(404).json({ error: 'No encontrado' }));

// Errores: mensaje claro en lugar de una pantalla rota
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? (err.message || 'Error del servidor') : err.public ? err.message : 'Solicitud no válida' });
});

module.exports = app;
module.exports.localUploadDir = store.uploadDir;
