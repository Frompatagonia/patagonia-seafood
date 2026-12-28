/**
 * Módulo de WhatsApp Business para el PROYECTO SOCIAL.
 *
 * Flujo de aprobación (según robot-recetas.txt y robot-publicaciones.txt):
 *   1. El robot manda el video borrador por WhatsApp al +5492236885095.
 *   2. Vos respondés: SI → publica; NO → no publica; nada → no publica, espera.
 *
 * Claves (nunca en el código): WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_NUMERO_DESTINO.
 *
 * [FIX 2026-12-26] guardarRespuestaWhatsApp() tenía un `await` dentro de una función
 * sincrónica -> SyntaxError que rompía TODO el módulo. Queda async y con writeFileSync importado.
 * También se cambió el upload de media a Blob (Node 20 / undici no acepta ReadStream en FormData).
 *
 * [FIX 2026-12-28] graphFetch(): `...opts` iba DESPUÉS de `headers` y pisaba el Authorization
 * cuando el llamador pasaba headers (Content-Type) -> Meta respondía 401 code 190
 * "Authentication Error" en POST /messages. Ahora `...opts` va primero y `headers` se fusiona al final.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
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
    ...opts,
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}`, ...(opts.headers || {}) }
  });
  const texto = await res.text();
  let json;
  try { json = JSON.parse(texto); } catch { json = { raw: texto }; }
  if (!res.ok) {
    throw new Error(`WhatsApp API error ${res.status}: ${JSON.stringify(json)}`);
  }
  return json;
}

/** Sube un video a WhatsApp y devuelve el media_id. */
async function subirMediaVideo(videoRuta) {
  const form = new FormData();
  const buf = readFileSync(videoRuta);
  form.append('file', new Blob([buf], { type: 'video/mp4' }), 'borrador.mp4');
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

/** Envía el borrador de publicación por WhatsApp al número destino. */
export async function enviarBorradorWhatsApp({ videoRuta, caption, numeroDestino = NUMERO_DESTINO }) {
  const mediaId = await subirMediaVideo(videoRuta);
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

/** Envía solo un texto de aviso por WhatsApp. */
export async function enviarTextoWhatsApp({ texto, numeroDestino = NUMERO_DESTINO }) {
  return graphFetch(`${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: numeroDestino,
      type: 'text',
      text: { body: String(texto || '').slice(0, 4000) }
    })
  });
}

/** Espera una respuesta de aprobación (SI / NO) en el archivo de estado. */
export async function esperarRespuestaAprobacion({ timeoutHoras = 1, archivoEstado = './proyecto social/ROBOT/estado-whatsapp.json' } = {}) {
  const fechaLimite = Date.now() + timeoutHoras * 60 * 60 * 1000;
  const intervalo = 30 * 1000;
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

/** Guarda la respuesta recibida (SI / NO). */
export async function guardarRespuestaWhatsApp(respuesta, archivoEstado = './proyecto social/ROBOT/estado-whatsapp.json') {
  writeFileSync(
    archivoEstado,
    JSON.stringify({
      respuesta: String(respuesta).toUpperCase().trim(),
      recibida: new Date().toISOString()
    }, null, 2)
  );
  console.log(`[WhatsApp] Respuesta guardada: ${respuesta}`);
}
