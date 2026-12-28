// ============================================
// WEBHOOK WHATSAPP CLOUD API (Cloudflare Worker)
// PROYECTO SOCIAL - From Patagonia Seafood
// Expone POST /webhook/whatsapp
// 100% nube, cero PC, cero comandos a mano
//
// [FIX 2026-12-26]
//  - path: se codifica segmento por segmento (conserva las "/" y codifica el espacio);
//    antes encodeURIComponent(path) convertía la "/" en %2F y rompía la ruta en GitHub.
//  - rama: ya no escribe en 'main'; usa env.GH_BRANCH (default 'recuperado-proyecto-social').
//  - Buffer: sigue usandose; requiere compatibility_flags = ["nodejs_compat"] en wrangler.toml.
//
// [FIX 2026-12-28] Endurecido para produccion:
//  - Solo se procesan mensajes de texto "SI" o "NO" enviados DESDE el numero destino
//    terminado en 5095. Cualquier otro numero o mensaje se ignora y se responde 200 igual.
//  - Si falta WHATSAPP_APP_SECRET (POST) o WHATSAPP_VERIFY_TOKEN (GET), falla cerrado.
//  - Una vez validados firma + remitente, SIEMPRE se responde 200 a Meta; si GitHub falla
//    se registra en console.error (sin exponer tokens) y no se le devuelve error a Meta.
//  - repository_dispatch a robot-publicar con client_payload { respuesta, modo: 'prueba' }.
//
// [FIX 2026-12-28 b] Ventana de 24 h de WhatsApp (mensajes libres, sin plantilla paga):
//  - TODO mensaje recibido del numero terminado en 5095 (HOLA, SI, NO o cualquier otro)
//    actualiza `ultimo_mensaje_5095` en estado-whatsapp.json, preservando el resto de los datos.
//  - HOLA u otro texto: solo renueva la ventana; NO dispara publicacion/dispatch.
//  - SI / NO: renueva la ventana + respuesta + recibida y dispara el dispatch (modo prueba).
//  - Otro numero: se ignora sin escribir nada.
// ============================================

const STATE_PATH = 'proyecto social/ROBOT/estado-whatsapp.json';
const DEFAULT_BRANCH = 'recuperado-proyecto-social';
const NUMERO_AUTORIZADO_SUFIJO = '5095';
const DISPATCH_EVENT = 'whatsapp-respuesta';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname !== '/webhook/whatsapp') {
      return new Response('Not found', { status: 404 });
    }

    if (request.method === 'GET') {
      return verificarWebhook(url, env);
    }

    if (request.method === 'POST') {
      return recibirMensaje(request, env);
    }

    return new Response('Method not allowed', { status: 405 });
  }
};

// -------------------- GET: verificacion de Meta --------------------

function verificarWebhook(url, env) {
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');

  if (!env.WHATSAPP_VERIFY_TOKEN) {
    return new Response('Falta configuracion', { status: 500 });
  }

  if (mode === 'subscribe' && token === env.WHATSAPP_VERIFY_TOKEN) {
    return new Response(challenge || '', { status: 200 });
  }

  return new Response('Forbidden', { status: 403 });
}

// -------------------- POST: mensajes de WhatsApp --------------------

async function recibirMensaje(request, env) {
  const signature = request.headers.get('x-hub-signature-256');
  if (!signature) {
    return new Response('Falta firma', { status: 401 });
  }

  if (!env.WHATSAPP_APP_SECRET) {
    return new Response('Falta configuracion', { status: 500 });
  }

  const body = await request.text();
  const expected = 'sha256=' + await hmacSha256(env.WHATSAPP_APP_SECRET, body);

  if (!timingSafeEqual(signature, expected)) {
    return new Response('Firma invalida', { status: 401 });
  }

  let json;
  try { json = JSON.parse(body); } catch {
    return new Response('JSON invalido', { status: 400 });
  }

  const mensaje = extraerMensajeWhatsApp(json);

  // Otro numero (o evento sin mensaje): se ignora sin escribir nada en GitHub.
  if (!mensaje || !esNumeroAutorizado(mensaje.from)) {
    return new Response('Ignorado', { status: 200 });
  }

  const texto = mensaje.texto;
  const esRespuesta = texto === 'SI' || texto === 'NO';
  const ahora = new Date().toISOString();

  // Cualquier mensaje del 5095 (HOLA, SI, NO u otro) renueva la ventana de 24 h.
  const cambios = { ultimo_mensaje_5095: ahora };
  if (esRespuesta) {
    cambios.respuesta = texto;
    cambios.recibida = ahora;
  }

  try {
    await actualizarEstadoGitHub(env, cambios);
    if (esRespuesta) {
      await dispatchGitHub(env, texto);
    }
  } catch (err) {
    // Despues de firma valida, Meta siempre recibe 200 (si no, reintenta en loop).
    console.error('[webhook] error avisando a GitHub:', String((err && err.message) || err));
  }

  return new Response(esRespuesta ? 'OK' : 'Ignorado', { status: 200 });
}

/** Autorizado = numero del remitente (solo digitos) termina en 5095. */
function esNumeroAutorizado(from) {
  const digitos = String(from || '').replace(/\D/g, '');
  return digitos.length >= 4 && digitos.endsWith(NUMERO_AUTORIZADO_SUFIJO);
}

// -------------------- Helpers --------------------

async function hmacSha256(secret, data) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

/** Devuelve { from (solo digitos), texto (MAYUSCULAS) } o null si no hay mensaje. */
function extraerMensajeWhatsApp(json) {
  try {
    const entry = json.entry?.[0];
    if (!entry) return null;
    const change = entry.changes?.[0];
    if (!change) return null;
    const value = change.value || {};
    const messages = value.messages;
    if (!Array.isArray(messages) || messages.length === 0) return null;
    const msg = messages[0];
    const from = String(msg.from || '').replace(/\D/g, '');
    if (msg.type !== 'text') return { from, texto: '' };
    const texto = String(msg.text?.body || '').trim().toUpperCase();
    return { from, texto };
  } catch {
    return null;
  }
}

/** Codifica el path segmento por segmento: conserva las "/" y codifica el espacio. */
function pathSeguro() {
  return STATE_PATH.split('/').map(encodeURIComponent).join('/');
}

/**
 * Lee estado-whatsapp.json en GitHub, fusiona `cambios` sobre lo que ya existe
 * (sin pisar datos previos: receta_id, respuesta anterior, pendiente, etc.) y lo guarda.
 */
async function actualizarEstadoGitHub(env, cambios) {
  const repo = env.GITHUB_REPO;
  const branch = env.GH_BRANCH || DEFAULT_BRANCH;
  const url = `https://api.github.com/repos/${repo}/contents/${pathSeguro()}`;

  let sha = null;
  let actual = {};
  const getRes = await fetch(`${url}?ref=${encodeURIComponent(branch)}`, {
    headers: {
      Authorization: `token ${env.GH_PAT}`,
      'User-Agent': 'whatsapp-webhook'
    }
  });
  if (getRes.status === 200) {
    const getJson = await getRes.json();
    sha = getJson.sha || null;
    try {
      actual = JSON.parse(Buffer.from(getJson.content || '', 'base64').toString('utf-8')) || {};
    } catch { actual = {}; }
  } else if (getRes.status !== 404) {
    console.error('[webhook] estado GitHub GET HTTP', getRes.status);
  }

  const nuevo = { ...actual, ...cambios };
  const content = Buffer.from(JSON.stringify(nuevo, null, 2) + '\n', 'utf-8').toString('base64');

  const putRes = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `token ${env.GH_PAT}`,
      'User-Agent': 'whatsapp-webhook',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      message: 'Estado WhatsApp: ' + (cambios.respuesta || 'ventana 24h'),
      content,
      sha,
      branch
    })
  });
  if (!putRes.ok) {
    console.error('[webhook] estado GitHub HTTP', putRes.status);
  }
}

async function dispatchGitHub(env, respuesta) {
  const repo = env.GITHUB_REPO;
  const url = `https://api.github.com/repos/${repo}/dispatches`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `token ${env.GH_PAT}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'whatsapp-webhook'
    },
    body: JSON.stringify({
      event_type: DISPATCH_EVENT,
      client_payload: { respuesta, modo: 'prueba' }
    })
  });
  if (!res.ok) {
    console.error('[webhook] dispatch GitHub HTTP', res.status);
  }
}
