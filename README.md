# PAVELIA · Joyería

Página web de la joyería **PAVELIA** con su propio **panel de administración**.

- **Tienda** (`/`): portada, promociones, destacados, catálogo con filtros y buscador,
  detalle de cada joya, "Mi bolsa" y pedido directo por **WhatsApp**, sección Nosotros y Contacto.
- **Administración** (`/admin`): subir productos con fotos, precios y ofertas, crear
  promociones con código y fechas, administrar categorías y editar todos los textos,
  fotos, WhatsApp y redes sociales de la página. Funciona también desde el celular.

## Cómo encenderla en tu computadora

Necesitas tener instalado [Node.js](https://nodejs.org) (versión 18 o más nueva).

```bash
npm install
```

```bash
npm start
```

Luego abre:

- Tienda: http://localhost:3000
- Administración: http://localhost:3000/admin

**Contraseña inicial del admin:** `pavelia2026` — cámbiala la primera vez que entres
(menú *Contraseña*).

## Uso del panel

| Sección | Para qué sirve |
| --- | --- |
| **Inicio** | Resumen y accesos rápidos. |
| **Productos** | Nuevo producto: fotos (arrastra o toca *+*), nombre, precio, precio de oferta, categoría, material y descripción. Interruptores: *Visible*, *Disponible* (apágalo si se agotó) y *Destacado*. |
| **Promociones** | Título, descripción, etiqueta (ej. `-20%`, `2x1`), código, fechas de inicio/fin e imagen. Con fechas, aparece y desaparece sola. |
| **Categorías** | Anillos, Collares, Aretes… y el orden en que aparecen. |
| **Mi página** | Nombre/logo, barra de anuncio, portada, "Sobre nosotros", WhatsApp, teléfono, correo, dirección, horario, redes y moneda. |
| **Contraseña** | Cambiar la contraseña del administrador. |

## Publicarla en Vercel (gratis)

1. En [vercel.com](https://vercel.com) → **Add New → Project** → importa el repositorio
   `pavelia` de GitHub. No cambies nada de la configuración (ya viene en `vercel.json`) → **Deploy**.
2. Dentro del proyecto ve a **Storage → Create → Blob**, elige acceso **Public**
   y conéctalo al proyecto (marca Production, Preview y Development).
3. Ve a **Deployments**, abre los tres puntos del último y elige **Redeploy**.
4. Entra a `https://TU-PROYECTO.vercel.app/admin` con la contraseña `pavelia2026`
   y **cámbiala** de inmediato.

Los productos, promociones, textos y fotos quedan guardados en Vercel Blob.
Los cambios del panel se ven en la tienda en unos 10 segundos.

Opcional: en **Settings → Environment Variables** puedes crear `ADMIN_PASSWORD`
para usar otra contraseña inicial.

## Dónde se guarda la información (en tu computadora)

- Datos: `data/db.json` y contraseña en `data/auth.json` (se crean solos).
- Fotos subidas: carpeta `uploads/`.
