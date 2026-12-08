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
// Archivos privados (contraseña, solicitudes de clientes): nombre con sufijo aleatorio imposible de adivinar
const privatePrefix = name => `pavelia/private-${name}-`;
const LEGACY_AUTH_PREFIX = 'pavelia/auth-';

/* ---------- Vercel Blob ---------- */
function blobStore() {
  const blob = require('@vercel/blob');
  // El almacenamiento puede ser "Public" o "Private": lo detectamos solo.
  let access = /^(public|private)$/.test(process.env.BLOB_ACCESS || '') ? process.env.BLOB_ACCESS : null;
  let detecting = null;
  const isAccessError = err => /private|public|access/i.test(String(err && err.message || err));
  async function tryGet(target, mode) {
    try { return await blob.get(target, { access: mode, useCache: false }); }
    catch (err) { if (err instanceof blob.BlobNotFoundError) return null; throw err; }
  }
  async function detect() {
    if (access) return access;
    if (!detecting) {
      detecting = (async () => {
        for (const mode of ['public', 'private']) {
          const r = await tryGet(DB_PATH, mode).catch(() => null);
          if (r && r.statusCode === 200) { r.stream.cancel().catch(() => {}); return (access = mode); }
        }
        // Almacenamiento vacío: probamos guardar un archivo pequeño
        try {
          await blob.put('pavelia/.tipo', 'ok', { access: 'public', allowOverwrite: true, addRandomSuffix: false });
          return (access = 'public');
        } catch (err) {
          if (isAccessError(err)) return (access = 'private');
          throw err;
        }
      })().finally(() => { detecting = null; });
    }
    return detecting;
  }
  const readText = async (target) => {
    const r = await tryGet(target, await detect());
    if (!r || r.statusCode !== 200) return null;
    return new Response(r.stream).text();
  };
  return {
    async readDb() {
      const text = await readText(DB_PATH);
      return text ? JSON.parse(text) : seed();
    },
    async writeDb(db) {
      await blob.put(DB_PATH, JSON.stringify(db), {
        access: await detect(), allowOverwrite: true, addRandomSuffix: false,
        contentType: 'application/json', cacheControlMaxAge: 60,
      });
    },
    async readPrivate(name) {
      let { blobs } = await blob.list({ prefix: privatePrefix(name) });
      // La contraseña de la versión anterior se guardaba con otro nombre
      if (!blobs.length && name === 'auth') ({ blobs } = await blob.list({ prefix: LEGACY_AUTH_PREFIX }));
      if (!blobs.length) return null;
      blobs.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
      const text = await readText(blobs[0].pathname);
      return text ? JSON.parse(text) : null;
    },
    async writePrivate(name, data) {
      const { blobs } = await blob.list({ prefix: privatePrefix(name) });
      if (name === 'auth') blobs.push(...(await blob.list({ prefix: LEGACY_AUTH_PREFIX })).blobs);
      await blob.put(privatePrefix(name) + 'data.json', JSON.stringify(data), {
        access: await detect(), addRandomSuffix: true, contentType: 'application/json', cacheControlMaxAge: 60,
      });
      if (blobs.length) await blob.del(blobs.map(b => b.url));
    },
    // Archivo con control de versiones: solo se guarda si nadie lo cambió desde que lo leímos
    async readVersioned(key) {
      const r = await tryGet(`pavelia/private-${key}.json`, await detect());
      if (!r || r.statusCode !== 200) return { data: null, etag: null };
      return { data: JSON.parse(await new Response(r.stream).text()), etag: r.blob.etag };
    },
    async writeVersioned(key, data, etag) {
      try {
        await blob.put(`pavelia/private-${key}.json`, JSON.stringify(data), {
          access: await detect(), addRandomSuffix: false, contentType: 'application/json', cacheControlMaxAge: 60,
          ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
        });
        return true;
      } catch (err) {
        if (err instanceof blob.BlobPreconditionFailedError || /exist|precondition/i.test(String(err && err.message))) return false;
        throw err;
      }
    },
    async saveImage(buffer, mimetype, ext) {
      const mode = await detect();
      const r = await blob.put(`pavelia/fotos/${Date.now()}${ext}`, buffer, {
        access: mode, addRandomSuffix: true, contentType: mimetype,
      });
      // Con almacenamiento privado, las fotos se muestran a través de la propia página
      return mode === 'public' ? r.url : '/api/foto/' + r.pathname.slice('pavelia/fotos/'.length);
    },
    async readImage(name) {
      const r = await tryGet('pavelia/fotos/' + name, await detect());
      if (!r || r.statusCode !== 200) return null;
      return { stream: r.stream, contentType: r.blob.contentType };
    },
  };
}

/* ---------- Archivos locales ---------- */
function fileStore() {
  const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
  const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
  const DB_FILE = path.join(DATA_DIR, 'db.json');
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
    async readPrivate(name) {
      const file = path.join(DATA_DIR, `${name}.json`);
      return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    },
    async writePrivate(name, data) { write(path.join(DATA_DIR, `${name}.json`), data); },
    // En la computadora hay un solo proceso: leer y guardar no se cruzan
    async readVersioned(key) {
      const file = path.join(DATA_DIR, key.split('-')[0] + '.json');
      return { data: fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null, etag: 'local' };
    },
    async writeVersioned(key, data) { write(path.join(DATA_DIR, key.split('-')[0] + '.json'), data); return true; },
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
  return { readDb: async () => seed(), readPrivate: async () => null, readVersioned: async () => ({ data: null, etag: null }), writeDb: fail, writePrivate: fail, writeVersioned: fail, saveImage: fail };
}

const store = USE_BLOB ? blobStore() : process.env.VERCEL ? missingBlobStore() : fileStore();
store.readAuth = () => store.readPrivate('auth');
store.writeAuth = data => store.writePrivate('auth', data);
module.exports = { USE_BLOB, store };
