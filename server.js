/* Para usar PAVELIA en tu computadora:  npm start */
const express = require('express');
const path = require('path');
const app = require('./app');

const PORT = process.env.PORT || 3000;
const site = express();
if (app.localUploadDir) site.use('/uploads', express.static(app.localUploadDir, { maxAge: '7d' }));
site.use(express.static(path.join(__dirname, 'public')));
site.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html')));
site.use(app);

site.listen(PORT, () => {
  console.log(`\n  PAVELIA lista en http://localhost:${PORT}`);
  console.log(`  Panel de administración: http://localhost:${PORT}/admin`);
  console.log(`  Contraseña inicial (si no la has cambiado): ${process.env.ADMIN_PASSWORD ? '(la de ADMIN_PASSWORD)' : 'pavelia2026'}\n`);
});
