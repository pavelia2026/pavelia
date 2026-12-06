/**
 * PAVELIA — servidor de la tienda y del panel de administración.
 * Guarda todo en data/db.json y las imágenes en uploads/.
 */
const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const SEED_FILE = path.join(__dirname, 'data', 'seed.json');
const SECRET_FILE = path.join(DATA_DIR, 'secret.key');
const DEFAULT_PASSWORD = process.env.ADMIN_PASSWORD || 'pavelia2026';
const SESSION_HOURS = 12;

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/* ---------- Base de datos (archivo JSON) ---------- */
function loadDb() {
  if (!fs.existsSync(DB_FILE)) {
    fs.copyFileSync(SEED_FILE, DB_FILE);
  }
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}
let db = loadDb();

function saveDb() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

const newId = () => crypto.randomBytes(6).toString('hex');

/* ---------- Seguridad / sesión ---------- */
function getSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (!fs.existsSync(SECRET_FILE)) {
    fs.writeFileSync(SECRET_FILE, crypto.randomBytes(32).toString('hex'));
  }
  return fs.readFileSync(SECRET_FILE, 'utf8').trim();
}
const SECRET = getSecret();

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function checkPassword(password) {
  const stored = db.auth && db.auth.passwordHash;
  if (!stored) {
    const a = Buffer.from(String(password));
    const b = Buffer.from(DEFAULT_PASSWORD);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(String(password), salt, 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}

function sign(value) {
  return crypto.createHmac('sha256', SECRET).update(value).digest('hex');
}
function makeToken() {
  const exp = Date.now() + SESSION_HOURS * 3600 * 1000;
  const v = (db.auth && db.auth.version) || 0;
  const payload = `admin.${exp}.${v}`;
  return `${payload}.${sign(payload)}`;
}
function validToken(token) {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 4) return false;
  const payload = parts.slice(0, 3).join('.');
  const expected = sign(payload);
  if (expected.length !== parts[3].length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts[3]))) return false;
  if (Number(parts[1]) < Date.now()) return false;
  return Number(parts[2]) === ((db.auth && db.auth.version) || 0);
}
function getCookie(req, name) {
  const header = req.headers.cookie || '';
  const match = header.split(';').map(s => s.trim()).find(s => s.startsWith(name + '='));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}
function requireAdmin(req, res, next) {
  if (validToken(getCookie(req, 'pavelia_admin'))) return next();
  res.status(401).json({ error: 'Sesión expirada. Vuelve a iniciar sesión.' });
}

// Freno simple contra intentos de contraseña repetidos
const attempts = new Map();
function tooManyAttempts(ip) {
  const now = Date.now();
  const list = (attempts.get(ip) || []).filter(t => now - t < 15 * 60 * 1000);
  attempts.set(ip, list);
  return list.length >= 10;
}

/* ---------- App ---------- */
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, 'public')));

/* ---------- API pública ---------- */
function promoIsLive(p) {
  if (!p.active) return false;
  const today = new Date().toISOString().slice(0, 10);
  if (p.startDate && today < p.startDate) return false;
  if (p.endDate && today > p.endDate) return false;
  return true;
}

app.get('/api/public', (req, res) => {
  res.json({
    settings: db.settings,
    categories: [...db.categories].sort((a, b) => (a.order || 0) - (b.order || 0)),
    products: db.products.filter(p => p.visible !== false),
    promotions: db.promotions.filter(promoIsLive),
  });
});

/* ---------- Sesión de administrador ---------- */
app.post('/api/login', (req, res) => {
  const ip = req.ip;
  if (tooManyAttempts(ip)) {
    return res.status(429).json({ error: 'Demasiados intentos. Espera 15 minutos.' });
  }
  if (!checkPassword((req.body && req.body.password) || '')) {
    attempts.get(ip).push(Date.now());
    return res.status(401).json({ error: 'Contraseña incorrecta' });
  }
  attempts.delete(ip);
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie',
    `pavelia_admin=${makeToken()}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}${secure ? '; Secure' : ''}`);
  res.json({ ok: true, usingDefaultPassword: !(db.auth && db.auth.passwordHash) });
});

app.post('/api/logout', (req, res) => {
  res.setHeader('Set-Cookie', 'pavelia_admin=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/me', (req, res) => {
  res.json({ loggedIn: validToken(getCookie(req, 'pavelia_admin')) });
});

/* ---------- API de administración ---------- */
const admin = express.Router();
admin.use(requireAdmin);

admin.get('/data', (req, res) => {
  res.json({
    settings: db.settings,
    categories: db.categories,
    products: db.products,
    promotions: db.promotions,
    usingDefaultPassword: !(db.auth && db.auth.passwordHash),
  });
});

const FIELDS = {
  products: ['name', 'description', 'price', 'salePrice', 'categoryId', 'images', 'material', 'featured', 'available', 'visible'],
  promotions: ['title', 'description', 'image', 'badge', 'code', 'startDate', 'endDate', 'active', 'categoryId'],
  categories: ['name', 'order'],
};

function clean(collection, body) {
  const out = {};
  for (const f of FIELDS[collection]) {
    if (body[f] !== undefined) out[f] = body[f];
  }
  if (collection === 'products') {
    out.price = Number(out.price) || 0;
    out.salePrice = out.salePrice === '' || out.salePrice == null ? null : Number(out.salePrice) || null;
    if (!Array.isArray(out.images)) out.images = [];
  }
  if (collection === 'categories') out.order = Number(out.order) || 0;
  return out;
}

for (const collection of Object.keys(FIELDS)) {
  admin.post(`/${collection}`, (req, res) => {
    const item = { id: newId(), ...clean(collection, req.body || {}), createdAt: new Date().toISOString() };
    db[collection].unshift(item);
    saveDb();
    res.json(item);
  });
  admin.put(`/${collection}/:id`, (req, res) => {
    const item = db[collection].find(x => x.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'No encontrado' });
    Object.assign(item, clean(collection, req.body || {}));
    saveDb();
    res.json(item);
  });
  admin.delete(`/${collection}/:id`, (req, res) => {
    db[collection] = db[collection].filter(x => x.id !== req.params.id);
    if (collection === 'categories') {
      db.products.forEach(p => { if (p.categoryId === req.params.id) p.categoryId = ''; });
    }
    saveDb();
    res.json({ ok: true });
  });
}

admin.put('/settings', (req, res) => {
  const allowed = Object.keys(db.settings);
  for (const k of allowed) {
    if (req.body && req.body[k] !== undefined) db.settings[k] = req.body[k];
  }
  saveDb();
  res.json(db.settings);
});

admin.put('/password', (req, res) => {
  const { current, next } = req.body || {};
  if (!checkPassword(current || '')) return res.status(400).json({ error: 'La contraseña actual no es correcta' });
  if (!next || String(next).length < 8) return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 8 caracteres' });
  db.auth = { passwordHash: hashPassword(String(next)), version: ((db.auth && db.auth.version) || 0) + 1 };
  saveDb();
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie',
    `pavelia_admin=${makeToken()}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}${secure ? '; Secure' : ''}`);
  res.json({ ok: true });
});

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => {
      const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' }[file.mimetype];
      cb(null, `${Date.now()}-${newId()}${ext}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.mimetype);
    cb(ok ? null : new Error('Solo se permiten imágenes JPG, PNG, WEBP o GIF'), ok);
  },
});

admin.post('/upload', (req, res) => {
  upload.single('image')(req, res, err => {
    if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'La imagen pesa más de 8 MB' : err.message });
    if (!req.file) return res.status(400).json({ error: 'No se recibió ninguna imagen' });
    res.json({ url: `/uploads/${req.file.filename}` });
  });
});

app.use('/api/admin', admin);

app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html')));

app.listen(PORT, () => {
  console.log(`\n  PAVELIA lista en http://localhost:${PORT}`);
  console.log(`  Panel de administración: http://localhost:${PORT}/admin`);
  if (!(db.auth && db.auth.passwordHash)) {
    console.log(`  Contraseña inicial del admin: ${process.env.ADMIN_PASSWORD ? '(la de ADMIN_PASSWORD)' : DEFAULT_PASSWORD}  ← cámbiala al entrar\n`);
  }
});
