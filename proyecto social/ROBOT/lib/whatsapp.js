/**
 * Módulo de WhatsApp Business para el PROYECTO SOCIAL.
 *
 * Flujo de aprobación (según robot-recetas.txt y robot-publicaciones.txt):
 *   1. El robot manda el video borrador por WhatsApp al número de aprobación.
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
 *
 * [FIX 2026-12-29] Revisión completa (ventana 24 h / pendiente):
 *  - Las credenciales WHATSAPP_TOKEN y WHATSAPP_PHONE_NUMBER_ID se validan recién al ENVIAR,
 *    no al importar el módulo. Antes, si faltaba alguna, el proceso moría antes de poder dejar
 *    el borrador como PENDIENTE o de avisar por Telegram/mail.
 *  - marcarPendienteLocal() y limpiarPendienteLocal() fusionan sobre el estado existente:
 *    nunca pisan receta_id, respuesta, recibida, ultimo_mensaje_5095, etc.
 *  - guardarRespuestaWhatsApp() también fusiona (antes reemplazaba todo el archivo).
 *  - Se exportan los helpers de ventana (leerEstadoWhatsApp, ventanaWhatsApp, etc.) para los tests.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { avisarPendiente } from './notificar.js';

const API_VERSION = 'v22.0';
const BASE_URL = `https://graph.facebook.com/${API_VERSION}`;
const VENTANA_HORAS = 24;
const NUMERO_DESTINO_DEFAULT = '+5492236885095';
const ESTADO_PATH_DEFAULT = './proyecto social/ROBOT/estado-whatsapp.json';

export const WHATSAPP_VENTANA_HORAS = VENTANA_HORAS;

// -------------------- Config (se lee recién al enviar) --------------------

function tokenWhatsApp() {
  const t = process.env.WHATSAPP_TOKEN;
  if (!t) throw new Error('Falta WHATSAPP_TOKEN. Agregalo en GitHub Secrets / variables de entorno.');
  return t;
}

function phoneNumberId() {
  const id = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!id) throw new Error('Falta WHATSAPP_PHONE_NUMBER_ID. Agregalo en GitHub Secrets / variables de entorno.');
  return id;
}

function numeroDestinoPorDefecto() {
  return process.env.WHATSAPP_NUMERO_DESTINO || NUMERO_DESTINO_DEFAULT;
}

function estadoPathPorDefecto() {
  return process.env.ESTADO_WHATSAPP_PATH || ESTADO_PATH_DEFAULT;
}

async function graphFetch(path, opts = {}) {
  const url = `${BASE_URL}/${path}`;
  const res = await fetch(url, {
    ...opts,
    headers: { Authorization: `Bearer ${tokenWhatsApp()}`, ...(opts.headers || {}) }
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

  const res = await fetch(`${BASE_URL}/${phoneNumberId()}/media`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenWhatsApp()}` },
    body: form
  });
  const texto = await res.text();
  let json;
  try { json = JSON.parse(texto); } catch { json = { raw: texto }; }
  if (!res.ok) throw new Error(`Error subiendo media: ${res.status} ${JSON.stringify(json)}`);
  return json.id;
}

// -------------------- Ventana de 24 h --------------------

/** Lee estado-whatsapp.json local (null si no existe, está vacío o está roto). */
export function leerEstadoWhatsApp(archivoEstado = estadoPathPorDefecto()) {
  try {
    if (!existsSync(archivoEstado)) return null;
    const texto = readFileSync(archivoEstado, 'utf-8');
    if (!texto || !texto.trim()) return null;
    const json = JSON.parse(texto);
    return json && typeof json === 'object' ? json : null;
  } catch {
    return null;
  }
}

/**
 * Ventana de atención al cliente de WhatsApp (mensajes libres, sin plantilla paga).
 * Devuelve { abierta, motivo, ultimo_mensaje_5095, horasTranscurridas, horasRestantes }.
 *  - abierta: true solo si ultimo_mensaje_5095 existe y tiene MENOS de 24 horas.
 *  - cerrada o sin dato: abierta false + motivo legible.
 */
export function ventanaWhatsApp(estado, ahora = Date.now()) {
  const ultimo = estado && estado.ultimo_mensaje_5095;
  if (!ultimo) {
    return {
      abierta: false,
      motivo: 'sin dato: estado-whatsapp.json no tiene ultimo_mensaje_5095',
      ultimo_mensaje_5095: null,
      horasTranscurridas: null,
      horasRestantes: 0
    };
  }

  const ts = Date.parse(String(ultimo));
  if (!Number.isFinite(ts)) {
    return {
      abierta: false,
      motivo: `ultimo_mensaje_5095 invalido: ${String(ultimo)}`,
      ultimo_mensaje_5095: String(ultimo),
      horasTranscurridas: null,
      horasRestantes: 0
    };
  }

  const ms = ahora - ts;
  const horas = ms / 3600000;
  const horasRedondeadas = Number(horas.toFixed(2));

  if (ms < 0) {
    return {
      abierta: false,
      motivo: `ultimo_mensaje_5095 en el futuro (reloj desfasado): ${String(ultimo)}`,
      ultimo_mensaje_5095: String(ultimo),
      horasTranscurridas: horasRedondeadas,
      horasRestantes: 0
    };
  }

  const horasRestantes = Math.max(0, Number((VENTANA_HORAS - horas).toFixed(2)));

  if (horas < VENTANA_HORAS) {
    return {
      abierta: true,
      motivo: `ventana abierta: ultimo mensaje del 5095 hace ${horasRedondeadas} h (limite ${VENTANA_HORAS} h)`,
      ultimo_mensaje_5095: String(ultimo),
      horasTranscurridas: horasRedondeadas,
      horasRestantes
    };
  }

  return {
    abierta: false,
    motivo: `ventana vencida: ultimo mensaje del 5095 hace ${horasRedondeadas} h (limite ${VENTANA_HORAS} h)`,
    ultimo_mensaje_5095: String(ultimo),
    horasTranscurridas: horasRedondeadas,
    horasRestantes: 0
  };
}

/** Fusiona el pendiente en estado-whatsapp.json local SIN pisar el resto de los datos. */
export function marcarPendienteLocal(archivoEstado, pendiente) {
  const actual = leerEstadoWhatsApp(archivoEstado) || {};
  const nuevo = { ...actual, pendiente, pendiente_desde: new Date().toISOString() };
  try {
    writeFileSync(archivoEstado, JSON.stringify(nuevo, null, 2) + '\n', 'utf-8');
    return true;
  } catch (e) {
    console.warn('[WhatsApp] No se pudo guardar pendiente local en', archivoEstado, '-', String((e && e.message) || e));
    return false;
  }
}

/** Quita el pendiente del estado local SIN pisar el resto de los datos. */
export function limpiarPendienteLocal(archivoEstado) {
  const actual = leerEstadoWhatsApp(archivoEstado);
  if (!actual) return false;
  const nuevo = { ...actual };
  delete nuevo.pendiente;
  delete nuevo.pendiente_desde;
  try {
    writeFileSync(archivoEstado, JSON.stringify(nuevo, null, 2) + '\n', 'utf-8');
    return true;
  } catch (e) {
    console.warn('[WhatsApp] No se pudo limpiar pendiente local en', archivoEstado, '-', String((e && e.message) || e));
    return false;
  }
}

/** Deriva el id de receta desde la ruta del video (ej: .../gambas-al-ajillo-video.mp4 -> gambas-al-ajillo). */
export function recetaIdDeVideo(videoRuta) {
  const base = String(videoRuta || '').split(/[\\/]/).pop() || '';
  return base.replace(/\.[a-zA-Z0-9]+$/, '').replace(/-video$/, '') || null;
}

/**
 * Envía el video borrador por WhatsApp respetando la ventana de 24 h.
 *  - Ventana cerrada o sin dato: NO envía (ni plantilla). Deja pendiente y avisa.
 *    Devuelve { enviado:false, pendiente:true, motivo, ventana, pendiente_dato, aviso }.
 *  - Ventana abierta: envía y limpia el pendiente. Si había pendiente, trasPendiente:true.
 */
export async function enviarBorradorWhatsApp({
  videoRuta,
  caption = '',
  numeroDestino = numeroDestinoPorDefecto(),
  archivoEstado = estadoPathPorDefecto(),
  ahora = Date.now(),
  pendientePrevio = false
} = {}) {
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
      pendiente_previo: !!(pendientePrevio || (estado && estado.pendiente)),
      aviso,
      guardado_local: guardadoLocal
    };
  }

  const pendienteEnEstado = (estado && estado.pendiente) || null;
  const habiaPendiente = !!(pendientePrevio || pendienteEnEstado);
  const mediaId = await subirMediaVideo(videoRuta);
  const json = await graphFetch(`${phoneNumberId()}/messages`, {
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
    pendiente_resuelto: habiaPendiente ? (pendienteEnEstado || { receta_id: null, origen: 'resultado-lupe.json' }) : null,
    ventana
  };
}

/** Envía solo un texto de aviso por WhatsApp (misma ventana de 24 h). */
export async function enviarTextoWhatsApp({
  texto,
  numeroDestino = numeroDestinoPorDefecto(),
  archivoEstado = estadoPathPorDefecto(),
  ahora = Date.now()
} = {}) {
  const ventana = ventanaWhatsApp(leerEstadoWhatsApp(archivoEstado), ahora);
  if (!ventana.abierta) {
    console.log(`[WhatsApp] VENTANA CERRADA (${ventana.motivo}). Texto de aviso NO enviado.`);
    return { messages: [], enviado: false, pendiente: false, motivo: ventana.motivo, ventana };
  }
  const json = await graphFetch(`${phoneNumberId()}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: numeroDestino,
      type: 'text',
      text: { body: String(texto || '').slice(0, 4000) }
    })
  });
  return { ...json, enviado: true, ventana };
}

/** Espera una respuesta de aprobación (SI / NO) en el archivo de estado. */
export async function esperarRespuestaAprobacion({
  timeoutHoras = 1,
  archivoEstado = estadoPathPorDefecto()
} = {}) {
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

/** Guarda la respuesta recibida (SI / NO) fusionando sobre el estado existente. */
export async function guardarRespuestaWhatsApp(respuesta, archivoEstado = estadoPathPorDefecto()) {
  const actual = leerEstadoWhatsApp(archivoEstado) || {};
  const nuevo = {
    ...actual,
    respuesta: String(respuesta).toUpperCase().trim(),
    recibida: new Date().toISOString()
  };
  writeFileSync(archivoEstado, JSON.stringify(nuevo, null, 2) + '\n', 'utf-8');
  console.log(`[WhatsApp] Respuesta guardada: ${respuesta}`);
}
