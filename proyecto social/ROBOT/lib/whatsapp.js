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
 *
 * [FIX 2026-12-28 b] Ventana de 24 h (mensajes libres, SIN plantilla paga):
 *  - Antes de enviar video o texto se lee estado-whatsapp.json y se verifica `ultimo_mensaje_5095`:
 *    solo se envía si ese último mensaje del número terminado en 5095 fue hace MENOS de 24 horas.
 *  - Ventana cerrada o sin dato: NO se envía por WhatsApp (ni plantilla). El borrador queda PENDIENTE
 *    en cola (estado-whatsapp.json local + resultado-lupe.json) y se avisa por Telegram o mail
 *    (lib/notificar.js).
 *  - Si había un borrador pendiente y la ventana está abierta, esta corrida lo envía y lo informa
 *    (trasPendiente: true).
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { avisarPendiente } from './notificar.js';

const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const NUMERO_DESTINO = process.env.WHATSAPP_NUMERO_DESTINO || '+5492236885095';
const ESTADO_PATH = process.env.ESTADO_WHATSAPP_PATH || './proyecto social/ROBOT/estado-whatsapp.json';

const API_VERSION = 'v22.0';
const BASE_URL = `https://graph.facebook.com/${API_VERSION}`;
const VENTANA_HORAS = 24;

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

// -------------------- Ventana de 24 h --------------------

/** Lee estado-whatsapp.json local (null si no existe o está roto). */
export function leerEstadoWhatsApp(archivoEstado = ESTADO_PATH) {
  try {
    if (!existsSync(archivoEstado)) return null;
    return JSON.parse(readFileSync(archivoEstado, 'utf-8'));
  } catch {
    return null;
  }
}

function escribirEstadoLocal(archivoEstado, estado) {
  try {
    writeFileSync(archivoEstado, JSON.stringify(estado, null, 2) + '\n', 'utf-8');
    return true;
  } catch {
    return false;
  }
}

/**
 * Ventana de 24 h de mensajes libres de WhatsApp.
 * Abierta si `ultimo_mensaje_5095` (lo guarda el webhook con cualquier mensaje del 5095)
 * es de hace MENOS de 24 horas. Sin dato o vencida => cerrada.
 */
export function ventanaWhatsApp(estado, ahora = Date.now()) {
  const iso = estado && estado.ultimo_mensaje_5095;
  if (!iso) {
    return { abierta: false, motivo: 'sin_ultimo_mensaje_5095', horas_desde: null, vence: null };
  }
  const t = Date.parse(iso);
  if (Number.isNaN(t)) {
    return { abierta: false, motivo: 'fecha_invalida', horas_desde: null, vence: null };
  }
  const horas = (ahora - t) / 3600000;
  const vence = new Date(t + VENTANA_HORAS * 3600000).toISOString();
  const abierta = horas < VENTANA_HORAS;
  return {
    abierta,
    motivo: abierta ? 'ventana_abierta' : 'ventana_vencida',
    horas_desde: Number(horas.toFixed(2)),
    vence
  };
}

function recetaIdDeVideo(videoRuta) {
  const base = String(videoRuta || '').split(/[\\/]/).pop() || '';
  return base.replace(/-video\.mp4$/i, '').replace(/\.mp4$/i, '') || null;
}

/** Deja el borrador en cola como pendiente en el estado local (sin pisar datos previos). */
function marcarPendienteLocal(archivoEstado, pendiente) {
  const actual = leerEstadoWhatsApp(archivoEstado) || {};
  return escribirEstadoLocal(archivoEstado, { ...actual, pendiente });
}

/** Al enviar con éxito, saca `pendiente` del estado local (sin pisar el resto). */
function limpiarPendienteLocal(archivoEstado) {
  const actual = leerEstadoWhatsApp(archivoEstado);
  if (!actual || !('pendiente' in actual)) return false;
  const resto = { ...actual };
  delete resto.pendiente;
  return escribirEstadoLocal(archivoEstado, resto);
}

// -------------------- Envíos --------------------

/**
 * Envía el borrador (video) por WhatsApp SOLO si la ventana de 24 h está abierta.
 * Ventana cerrada/sin dato: NO envía por WhatsApp (ni plantilla), deja el borrador PENDIENTE
 * y avisa por Telegram/mail. Devuelve { enviado:false, pendiente:true, motivo, ... }.
 */
export async function enviarBorradorWhatsApp({
  videoRuta,
  caption,
  numeroDestino = NUMERO_DESTINO,
  archivoEstado = ESTADO_PATH,
  ahora = Date.now(),
  pendientePrevio = false
}) {
  const estado = leerEstadoWhatsApp(archivoEstado);
  const ventana = ventanaWhatsApp(estado, ahora);

  if (!ventana.abierta) {
    const pendiente = {
      receta_id: recetaIdDeVideo(videoRuta),
      caption: caption || '',
      video: String(videoRuta || '').split(/[\\/]/).pop() || null,
      creado: new Date(ahora).toISOString(),
      motivo: ventana.motivo
    };
    const guardadoLocal = marcarPendienteLocal(archivoEstado, pendiente);
    const aviso = await avisarPendiente(
      `Lupe: el borrador "${pendiente.receta_id || 'sin id'}" quedo PENDIENTE en cola.\n` +
      `Motivo: ventana WhatsApp 24h cerrada (${ventana.motivo}). No se envio nada por WhatsApp ni plantilla.\n` +
      `Para habilitarlo, el numero terminado en 5095 tiene que mandar cualquier mensaje (HOLA/SI/NO) al robot; la proxima corrida lo envia.`
    );
    console.log(`[WhatsApp] VENTANA CERRADA (${ventana.motivo}). No se envia. Borrador pendiente. Aviso: ${JSON.stringify(aviso)}`);
    return {
      enviado: false,
      pendiente: true,
      motivo: ventana.motivo,
      ventana,
      pendiente_dato: pendiente,
      aviso,
      guardado_local: guardadoLocal
    };
  }

  const habiaPendiente = !!(pendientePrevio || (estado && estado.pendiente));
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
  limpiarPendienteLocal(archivoEstado);
  return {
    enviado: true,
    messageId: json.messages?.[0]?.id,
    contacto: numeroDestino,
    timestamp: new Date(ahora).toISOString(),
    trasPendiente: habiaPendiente,
    ventana
  };
}

/** Envía solo un texto de aviso por WhatsApp (misma ventana de 24 h). */
export async function enviarTextoWhatsApp({ texto, numeroDestino = NUMERO_DESTINO, archivoEstado = ESTADO_PATH, ahora = Date.now() }) {
  const ventana = ventanaWhatsApp(leerEstadoWhatsApp(archivoEstado), ahora);
  if (!ventana.abierta) {
    console.log(`[WhatsApp] VENTANA CERRADA (${ventana.motivo}). Texto de aviso NO enviado.`);
    return { messages: [], enviado: false, motivo: ventana.motivo, ventana };
  }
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
