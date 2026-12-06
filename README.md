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

## Dónde se guarda la información

- Datos (productos, promociones, textos): `data/db.json` (se crea solo a partir de `data/seed.json`).
- Fotos subidas: carpeta `uploads/`.

Haz copia de seguridad de esas dos cosas de vez en cuando.

## Publicarla en internet

Se puede subir a cualquier servicio que ejecute Node.js (Render, Railway, un VPS, etc.):

- Comando de inicio: `npm start`
- Variables opcionales:
  - `PORT` — puerto (lo pone el servicio automáticamente).
  - `ADMIN_PASSWORD` — contraseña inicial distinta a la de ejemplo.
  - `DATA_DIR` y `UPLOAD_DIR` — carpetas donde guardar datos y fotos. **Importante:** en
    servicios como Render o Railway apúntalas a un *disco persistente*; si no, los cambios
    se borran cada vez que el servicio se reinicia.
