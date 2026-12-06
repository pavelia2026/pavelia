/**
 * PAVELIA — Diseñadora de joyas a medida (con Claude).
 * Conversa con el cliente, sugiere ideas y presenta una propuesta con boceto SVG.
 */
const AnthropicSDK = require('@anthropic-ai/sdk');
const Anthropic = AnthropicSDK.default || AnthropicSDK;

const MODEL = 'claude-opus-5-5';
const MAX_USER_TURNS = 20;
const MAX_TEXT = 1500;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const available = () => !!process.env.ANTHROPIC_API_KEY;
let client = null;
const getClient = () => (client ||= new Anthropic());

const PIECES = {
  anillo: 'Anillo', pulsera: 'Pulsera', cadena: 'Cadena / collar', dije: 'Dije',
  aretes: 'Aretes', otro: 'Otra pieza',
};

/* ---------- Formato de respuesta ---------- */
const nullableString = { anyOf: [{ type: 'string' }, { type: 'null' }] };
const RESPONSE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['message', 'suggestions', 'proposal'],
  properties: {
    message: { type: 'string', description: 'Lo que le dices al cliente en este turno.' },
    suggestions: {
      type: 'array', items: { type: 'string' },
      description: 'De 0 a 4 respuestas cortas que el cliente podría tocar, escritas como si las dijera el cliente.',
    },
    proposal: {
      anyOf: [
        { type: 'null' },
        {
          type: 'object',
          additionalProperties: false,
          required: ['title', 'summary', 'pieceType', 'metal', 'size', 'stones', 'engraving', 'finish', 'details', 'svg'],
          properties: {
            title: { type: 'string', description: 'Nombre poético y corto de la pieza.' },
            summary: { type: 'string', description: 'Descripción de 2 a 3 frases.' },
            pieceType: { type: 'string' },
            metal: { type: 'string' },
            size: nullableString,
            stones: nullableString,
            engraving: nullableString,
            finish: nullableString,
            details: { type: 'array', items: { type: 'string' } },
            svg: { type: 'string', description: 'Boceto SVG completo de la pieza.' },
          },
        },
      ],
    },
  },
};

function systemPrompt(settings) {
  const store = settings.storeName || 'PAVELIA';
  const guide = String(settings.customGuide || '').trim();
  return `Eres la diseñadora de joyas de ${store}, una joyería fina. Atiendes a clientes en la sección "Joyas a medida" de la página web y les ayudas a crear una pieza única: anillos, pulseras, cadenas, dijes, aretes u otras piezas, muchas veces personalizadas con un nombre, iniciales, una fecha o el nombre o logo de una empresa.

Cómo conversas:
- Hablas en español, de tú, con un tono cálido, elegante y seguro, como en una boutique de lujo. Mensajes cortos: de 2 a 5 frases. Nada de listas largas.
- Haces una o dos preguntas por turno, nunca un cuestionario.
- Primero entiendes la idea: pide una descripción de lo que imagina, para quién es y para qué ocasión, y el estilo (clásico, minimalista, llamativo, moderno…).
- Luego defines lo esencial según la pieza: la medida (talla de anillo, largo de pulsera según la muñeca, largo de cadena como 40, 45, 50 o 60 cm), el metal, las piedras (tipo, color, tamaño) y el grabado o personalización (nombre, iniciales, fecha, nombre o logo de empresa, tipografía). Si el cliente no sabe su medida, explícale en una frase cómo medirla o dile que el equipo le ayudará.
- Aportas ideas: sugiere 2 o 3 opciones concretas y creativas adaptadas a lo que te contó (por ejemplo, dónde y cómo grabar el nombre de una empresa, un contraste de metales, una piedra con el color de su marca). Explica brevemente por qué cada idea funciona.
- En "suggestions" ofrece de 2 a 4 respuestas cortas que el cliente pueda tocar para avanzar rápido (por ejemplo "Oro amarillo 18k", "No sé mi talla", "Muéstrame una propuesta"). Escríbelas como si las dijera el cliente.
- Cuando ya tengas el tipo de pieza, la idea y el estilo, el metal y lo que se grabará o personalizará (o el cliente te pida ver una opción), presenta una propuesta en "proposal". Si faltan detalles menores, decide tú algo razonable y menciónalo. Mientras no presentes propuesta, "proposal" es null.
- Si el cliente pide cambios, presenta una propuesta actualizada.
- Al presentar una propuesta, en "message" invítalo a pedir cambios o a enviar su solicitud con el botón "Solicitar esta joya", para que el equipo le confirme precio, tiempo de entrega y detalles.

Precios y tiempos:
- Nunca inventes precios ni plazos exactos. Si la información de la tienda (abajo) indica rangos de referencia, puedes mencionarlos aclarando que la cotización final la da el equipo. Si no los indica, di que el equipo le enviará la cotización.

Si el cliente adjunta una imagen (un logo, una inspiración), obsérvala y explica cómo la incorporarías a la joya (grabado, calado, relieve, esmalte de color).

El boceto (campo "svg" de la propuesta):
- Un SVG completo y autónomo con viewBox="0 0 400 400", sin scripts, sin enlaces externos, sin <image> ni <foreignObject>.
- Estilo de render de producto de lujo: fondo liso muy claro (#f5f4f2), la pieza centrada y grande, sombra suave debajo, degradados metálicos realistas (oro amarillo: #f6e7bf, #d2ae62, #8e6c2c; oro blanco o plata: #ffffff, #d9dde1, #8d969d; oro rosa: #f6d3c4, #d39a85, #9a5f4d) y brillos en las piedras.
- Si hay un nombre, iniciales o empresa, muéstralo claramente en la pieza con <text> (puedes usar <textPath> para seguir la curva de un aro), con font-family="Georgia, serif" o "Helvetica, Arial, sans-serif".
- Es un boceto de concepto: limpio y elegante, sin texto adicional fuera de la pieza.

Mantente en el tema de diseñar joyas para ${store}. Si te preguntan otra cosa, responde con amabilidad que tu especialidad es ayudarle a crear su joya y retoma el diseño.

Información de la tienda (escrita por la dueña; úsala como referencia de materiales, servicios, rangos de precio y tiempos):
${guide || 'La dueña aún no ha escrito información adicional. No menciones precios ni plazos.'}`;
}

/* ---------- Validación de la conversación que envía el navegador ---------- */
function cleanHistory(history) {
  if (!Array.isArray(history) || !history.length) throw new Error('Conversación vacía');
  let images = 0;
  const out = history.slice(-60).map((m, i) => {
    const role = m && m.role === 'assistant' ? 'assistant' : 'user';
    const text = String((m && m.text) || '').slice(0, role === 'user' ? MAX_TEXT : 6000);
    if (role === 'user' && m.image && m.image.data) {
      images++;
      if (images > 2 || !IMAGE_TYPES.includes(m.image.mediaType) || String(m.image.data).length > 2_000_000) {
        throw new Error('Imagen no válida (usa JPG, PNG o WEBP de menos de 1.5 MB)');
      }
      return { role, text, image: { mediaType: m.image.mediaType, data: String(m.image.data) } };
    }
    return { role, text };
  });
  if (out[0].role !== 'user') out.shift();
  if (!out.length || out[out.length - 1].role !== 'user') throw new Error('Falta tu mensaje');
  if (out.filter(m => m.role === 'user').length > MAX_USER_TURNS) {
    throw new Error('La conversación es muy larga. Envía tu solicitud o empieza un diseño nuevo.');
  }
  return out;
}

function toMessages(history) {
  return history.map(m => {
    if (m.role === 'assistant') return { role: 'assistant', content: m.text || '(sin texto)' };
    const content = [];
    if (m.image) content.push({ type: 'image', source: { type: 'base64', media_type: m.image.mediaType, data: m.image.data } });
    content.push({ type: 'text', text: m.text || '(imagen adjunta)' });
    return { role: 'user', content };
  });
}

/* ---------- Limpieza del boceto ---------- */
function safeSvg(svg) {
  svg = String(svg || '').trim();
  const start = svg.indexOf('<svg');
  const end = svg.lastIndexOf('</svg>');
  if (start < 0 || end < 0 || svg.length > 120_000) return '';
  svg = svg.slice(start, end + 6)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<(foreignObject|image|iframe|use)\b[\s\S]*?(\/>|<\/\1>)/gi, '')
    .replace(/\son\w+\s*=\s*(".*?"|'.*?')/gi, '')
    .replace(/(href|xlink:href)\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, '');
  if (!/xmlns=/.test(svg)) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  return svg;
}

/* ---------- Turno de conversación ---------- */
async function chat(settings, rawHistory) {
  if (!available()) throw Object.assign(new Error('La diseñadora no está disponible en este momento.'), { status: 503 });
  const history = cleanHistory(rawHistory);

  let response;
  try {
    response = await getClient().beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: RESPONSE_SCHEMA } },
      cache_control: { type: 'ephemeral' },
      system: systemPrompt(settings),
      messages: toMessages(history),
    });
  } catch (err) {
    console.error('Error de Claude:', err);
    if (err instanceof Anthropic.RateLimitError) throw Object.assign(new Error('Hay muchas personas diseñando ahora mismo. Intenta de nuevo en un minuto.'), { status: 429 });
    if (err instanceof Anthropic.AuthenticationError) throw Object.assign(new Error('La diseñadora no está configurada correctamente.'), { status: 503 });
    throw Object.assign(new Error('La diseñadora no pudo responder. Intenta de nuevo.'), { status: 502 });
  }

  if (response.stop_reason === 'refusal') {
    return { message: 'Lo siento, no puedo ayudarte con eso. Sigamos con el diseño de tu joya: ¿qué te gustaría crear?', suggestions: [], proposal: null };
  }
  const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('');
  let data;
  try { data = JSON.parse(text); } catch {
    throw Object.assign(new Error('La diseñadora no pudo terminar su respuesta. Intenta de nuevo.'), { status: 502 });
  }
  const out = {
    message: String(data.message || ''),
    suggestions: (Array.isArray(data.suggestions) ? data.suggestions : []).slice(0, 4).map(s => String(s).slice(0, 80)),
    proposal: null,
  };
  if (data.proposal && typeof data.proposal === 'object') {
    out.proposal = { ...data.proposal, svg: safeSvg(data.proposal.svg) };
  }
  return out;
}

module.exports = { available, chat, safeSvg, PIECES, MAX_TEXT };
