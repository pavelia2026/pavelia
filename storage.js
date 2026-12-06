/**
 * Almacenamiento de PAVELIA.
 * - En Vercel (con Vercel Blob conectado): datos y fotos se guardan en Blob.
 * - En tu computadora: datos en data/*.json y fotos en uploads/.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const USE_BLOB = !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const SEED_FILE = path.join(__dirname, 'data', 'seed.json');
const seed = () => JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
const DB_PATH = 'pavelia/db.json';
const AUTH_PREFIX = 'pavelia/auth-';

/* ---------- Vercel Blob ---------- */
function blobStore() {
  const blob = require('@vercel/blob');
  const friendly = err => {
    const msg = String(err && err.message || err);
    if (/private/i.test(msg) && /public/i.test(msg)) {
      return new Error('Tu almacenamiento Blob de Vercel está configurado como privado. Crea uno "Public" y conéctalo al proyecto.');
    }
    return err;
  };
  const readText = async (target) => {
    const r = await blob.get(target, { access: 'public', useCache: false });
    if (!r || r.statusCode !== 200) return null;
    return new Response(r.stream).text();
  };
  return {
    async readDb() {
      try {
        const text = await readText(DB_PATH);
        return text ? JSON.parse(text) : seed();
      } catch (err) {
        if (err instanceof blob.BlobNotFoundError) return seed();
        throw friendly(err);
      }
    },
    async writeDb(db) {
      try {
        await blob.put(DB_PATH, JSON.stringify(db), {
          access: 'public', allowOverwrite: true, addRandomSuffix: false,
          contentType: 'application/json', cacheControlMaxAge: 60,
        });
      } catch (err) { throw friendly(err); }
    },
    // La contraseña se guarda en un archivo con nombre aleatorio imposible de adivinar
    async readAuth() {
      const { blobs } = await blob.list({ prefix: AUTH_PREFIX });
      if (!blobs.length) return null;
      blobs.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
      const text = await readText(blobs[0].url);
      return text ? JSON.parse(text) : null;
    },
    async writeAuth(auth) {
      const { blobs } = await blob.list({ prefix: AUTH_PREFIX });
      try {
        await blob.put(AUTH_PREFIX + 'data.json', JSON.stringify(auth), {
          access: 'public', addRandomSuffix: true, contentType: 'application/json', cacheControlMaxAge: 60,
        });
      } catch (err) { throw friendly(err); }
      if (blobs.length) await blob.del(blobs.map(b => b.url));
    },
    async saveImage(buffer, mimetype, ext) {
      try {
        const r = await blob.put(`pavelia/fotos/${Date.now()}${ext}`, buffer, {
          access: 'public', addRandomSuffix: true, contentType: mimetype,
        });
        return r.url;
      } catch (err) { throw friendly(err); }
    },
  };
}

/* ---------- Archivos locales ---------- */
function fileStore() {
  const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
  const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
  const DB_FILE = path.join(DATA_DIR, 'db.json');
  const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const write = (file, data) => {
    fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2));
    fs.renameSync(file + '.tmp', file);
  };
  return {
    uploadDir: UPLOAD_DIR,
    async readDb() { return fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : seed(); },
    async writeDb(db) { write(DB_FILE, db); },
    async readAuth() { return fs.existsSync(AUTH_FILE) ? JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8')) : null; },
    async writeAuth(auth) { write(AUTH_FILE, auth); },
    async saveImage(buffer, mimetype, ext) {
      const name = `${Date.now()}-${crypto.randomBytes(5).toString('hex')}${ext}`;
      fs.writeFileSync(path.join(UPLOAD_DIR, name), buffer);
      return `/uploads/${name}`;
    },
  };
}

/* ---------- En Vercel pero sin Blob conectado ---------- */
function missingBlobStore() {
  const fail = async () => {
    throw new Error('Falta conectar el almacenamiento: en Vercel abre tu proyecto → Storage → Create → Blob (Public) y conéctalo. Luego haz Redeploy.');
  };
  return { readDb: async () => seed(), readAuth: async () => null, writeDb: fail, writeAuth: fail, saveImage: fail };
}

const store = USE_BLOB ? blobStore() : process.env.VERCEL ? missingBlobStore() : fileStore();
module.exports = { USE_BLOB, store };
