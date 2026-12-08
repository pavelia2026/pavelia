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

## Joyas a medida (diseñadora con inteligencia artificial)

En la sección **"Crea una joya única"** el cliente elige qué quiere crear (anillo, pulsera,
cadena, dije, aretes u otra idea) y conversa con una diseñadora virtual hecha con Claude.
La diseñadora le pide una descripción, le sugiere ideas, define medida, metal, piedras y grabado
(nombre, iniciales o el nombre/logo de una empresa; el cliente puede adjuntar su logo) y le
muestra una **propuesta con boceto**. El cliente envía su solicitud con nombre y WhatsApp, y
esta llega al panel en **Joyas a medida**, donde puedes ver el boceto, la conversación y
cambiar el estado (nuevo, contactado, cotizado, en producción, entregado).

### Cómo activarla

1. Crea una cuenta en [platform.claude.com](https://platform.claude.com) y agrega saldo
   en **Billing**.
2. En **API Keys** crea una clave.
3. En Vercel: **Settings → Environment Variables** → agrega `ANTHROPIC_API_KEY` con esa clave
   (Production, Preview y Development) → **Redeploy**.
4. En el panel, **Mi página → Joyas a medida**, escribe la *Información para la diseñadora*:
   materiales que trabajas, piedras, servicios, precios de referencia y tiempos de entrega.
   Si no escribes precios, la diseñadora nunca los menciona.

Mientras no exista la clave, la sección no aparece en la tienda.

**Costo aproximado:** cada mensaje de la diseñadora cuesta unos centavos de dólar
(la respuesta con boceto es la más cara). Una conversación completa suele costar
menos de 0.50 USD. Para evitar abusos hay un límite de 20 mensajes por diseño y de
40 mensajes por hora por persona. Puedes ver el gasto en platform.claude.com → Usage.

## Taller e inventario

En el panel, la sección **Taller e inventario** controla la materia prima hasta la joya terminada:

- **Materia prima**: cada compra (oro, plata, piedras, insumos) queda como un **lote** con código (L-0001), peso, pureza, costo, proveedor, factura, ubicación y fotos. Etiqueta con código de barras para imprimir.
- **Fundición o aleación**: por ejemplo, 750 g de oro 24k + 250 g de liga = oro 18k. Calcula la merma y crea el lote nuevo con su costo.
- **Órdenes de taller** (OP-0001): el material que se entrega al artesano, los pesajes por etapa, lo que devuelve y, al terminar, la **merma** (en gramos, %, metal fino y dinero), el metal recuperado y el costo de la joya. Avisa si la merma pasa del límite.
- **Joyas en stock** (J-0001): cada joya muestra de qué lotes está hecha, cuánto se usó de cada uno y cuándo se compró. Se puede publicar en la tienda con un botón.
- **Movimientos**: cada entrada, salida, devolución, merma y ajuste, con fecha y quién lo hizo. Se puede exportar a Excel.
- **Conteo físico ciego** y **ajustes** con motivo obligatorio.
- **Cámara inteligente**: al tomar fotos revisa la luz, la nitidez y los reflejos, se queda con la foto más nítida de una ráfaga y mejora la luz automáticamente.

En **Precios y ajustes** pon el precio del gramo de oro y plata puros para ver el valor de tu inventario.

## Dónde se guarda la información (en tu computadora)

- Datos: `data/db.json`, contraseña en `data/auth.json` y solicitudes a medida en `data/requests.json` (se crean solos).
- Fotos subidas: carpeta `uploads/`.
