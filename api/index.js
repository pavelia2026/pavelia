// Punto de entrada para Vercel: todas las rutas /api/* llegan aquí (ver vercel.json).
const app = require('../app');

module.exports = (req, res) => {
  // Si Vercel entrega la ruta reescrita (/api/index?__path=...), recuperamos la original.
  const url = new URL(req.url, 'http://x');
  const original = url.searchParams.get('__path');
  url.searchParams.delete('__path');
  if (url.pathname.startsWith('/api/index') && original !== null) {
    const qs = url.searchParams.toString();
    req.url = `/api/${original}${qs ? '?' + qs : ''}`;
  } else if (original !== null) {
    const qs = url.searchParams.toString();
    req.url = url.pathname + (qs ? '?' + qs : '');
  }
  return app(req, res);
};
