/**
 * Módulo de WhatsApp Business para el PROYECTO SOCIAL.
 *
 * Flujo de aprobación (según robot-recetas.txt y robot-publicaciones.txt):
 *   1. El robot manda el video borrador por WhatsApp al +5492236885095.
 *   2. Vos respondés:
 *      - SI  → publica ahora mismo en Instagram y Facebook.
 *      - NO  → no publica, la saltea, no la vuelve a mandar (NO = ANULAR = NO PUBLICAR).
 *      - nada → NO publica, espera SI. Nunca publica solo.
 *
 * Clave (nunca en el código): WHATSAPP_TOKEN en GitHub Secrets / variables de entorno.
 * Se usa WhatsApp Business Cloud API (Meta). Requiere un número de teléfono de negocio
 * conectado y un webhook configurado para recibir respuestas.
 */

import { createReadStream } from 'node:fs';
import { readFileSync } from 'node:fs';

const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID; // ID del número de negocio
const NUMERO_DESTINO = process.env.WHATSAPP_NUMERO_DESTINO || '+5492236885095';

const API_VERSION = 'v22.0';
const BASE_URL = `https://graph.facebook.com/${API_VERSION}`;

if (!WHATSAPP_TOKEN) {
  throw new Error('Falta WHATSAPP_TOKEN. Agregalo en GitHub Secrets / variables de entorno.');
}
if (!WHATSAPP_PHONE_NUMBER_ID) {
  throw new Error('Falta WHATSAPP_PHONE_NUMBER_ID. Agregalo en GitHub Secrets / variables de entorno.');
}

async function graphFetch(path, opts = {}) {
  const url = `${BASE_URL}/${path}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}`, ...opts.headers },
    ...opts
  });
  const texto = await res.text();
  let json;
  try { json = JSON.parse(texto); } catch { json = { raw: texto }; }
  if (!res.ok) {
    throw new Error(`WhatsApp API error ${res.status}: ${JSON.stringify(json)}`);
  }
  return json;
}

/**
 * Sube un video a WhatsApp y devuelve el media_id.
 */
async function subirMediaVideo(videoRuta) {
  const form = new FormData();
  const file = createReadStream(videoRuta);
  // Nota: en Node 18+ FormData acepta ReadableStream. Si falla, ajustar según el runtime.
  form.append('file', file);
  form.append('type', 'video/mp4');
  form.append('messaging_product', 'whatsapp');

  const res = await fetch(`${BASE_URL}/${WHATSAPP_PHONE_NUMBER_ID}/media`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` },
    body: form
  });
  const texto = await res.text();
  let json;
  try { json = JSON.parse(texto); } catch { json = { raw: texto }; }
  if (!res.ok) throw new Error(`Error subiendo media: ${res.status} ${JSON.stringify(json)}`);
  return json.id;
}

/**
 * Envía el borrador de publicación por WhatsApp al número destino.
 * Devuelve el message_id de WhatsApp para poder correlacionar la respuesta.
 */
export async function enviarBorradorWhatsApp({ videoRuta, caption, numeroDestino = NUMERO_DESTINO }) {
  const mediaId = await subirMediaVideo(videoRuta);

  // Enviar video con caption
  const json = await graphFetch(`${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: numeroDestino,
      type: 'video',
      video: { id: mediaId, caption }
    })
  });

  return {
    messageId: json.messages?.[0]?.id,
    contacto: numeroDestino,
    timestamp: new Date().toISOString()
  };
}

/**
 * Envía solo un texto de aviso por WhatsApp (útil para notificar que se publicó o se saltó).
 */
export async function enviarTextoWhatsApp({ texto, numeroDestino = NUMERO_DESTINO }) {
  return graphFetch(`${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: numeroDestino,
      type: 'text',
      text: { body: texto }
    })
  });
}

/**
 * Espera una respuesta de aprobación (SI / NO) por WhatsApp.
 *
 * Implementación práctica: lee los mensajes entrantes del webhook (archivo de estado
 * o endpoint de webhook). Como el robot vive en la nube (GitHub Actions / servidor),
 * se asume que hay un webhook de WhatsApp que escribe los mensajes entrantes a
 * un archivo de estado o los expone. Acá se provee la estructura para consultar.
 * IMPORTANTE: Si no hay respuesta, NO se publica nunca solo. Siempre espera tu SI.
 *
 * @param {number} timeoutHoras - tiempo de espera (1 por defecto)
 * @returns {Promise<'SI' | 'NO' | 'TIMEOUT'>}
 */
export async function esperarRespuestaAprobacion({ timeoutHoras = 1, archivoEstado = './proyecto social/ROBOT/estado-whatsapp.json' } = {}) {
  const fechaLimite = Date.now() + timeoutHoras * 60 * 60 * 1000;
  const intervalo = 30 * 1000; // chequea cada 30 segundos

  while (Date.now() < fechaLimite) {
    try {
      const estado = JSON.parse(readFileSync(archivoEstado, 'utf-8'));
      const respuesta = (estado.respuesta || '').toUpperCase().trim();
      if (respuesta === 'SI') return 'SI';
      if (respuesta === 'NO') return 'NO';
    } catch {
      // aún no hay archivo de estado o está vacío, seguimos esperando
    }
    await new Promise((r) => setTimeout(r, intervalo));
  }
  return 'TIMEOUT';
}

/**
 * Utilidad para que vos (o el webhook) guardes la respuesta recibida.
 * Uso: guardarRespuestaWhatsApp('SI') o guardarRespuestaWhatsApp('NO')
 */
export function guardarRespuestaWhatsApp(respuesta, archivoEstado = './proyecto social/ROBOT/estado-whatsapp.json') {
  const fs = await import('node:fs');
  fs.writeFileSync(
    archivoEstado,
    JSON.stringify({
      respuesta: String(respuesta).toUpperCase().trim(),
      recibida: new Date().toISOString()
    }, null, 2)
  );
  console.log(`[WhatsApp] Respuesta guardada: ${respuesta}`);
}
