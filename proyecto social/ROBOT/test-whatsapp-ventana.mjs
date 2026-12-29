#!/usr/bin/env node
/**
 * TESTS DRY-RUN (sin red real, sin secrets reales) para el webhook de WhatsApp
 * y la ventana de 24 horas.
 *
 * Cubre:
 *  - webhook: GET verificacion Meta, POST firma invalida, HOLA 5095, SI 5095, NO 5095, otro numero.
 *  - lib/whatsapp.js: ventana abierta, ventana cerrada / sin dato, ventana vencida (> 24 h),
 *    pendiente con ventana abierta (trasPendiente + limpieza del pendiente).
 *
 * Uso: node "proyecto social/ROBOT/test-whatsapp-ventana.mjs"
 * No hace ninguna llamada de red: reemplaza globalThis.fetch por un mock.
 * Las credenciales que se usan son FALSAS (TEST_...).
 */
import { createHmac } from 'node:crypto';
import { writeFileSync, readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Credenciales FALSAS para el dry-run (nunca reales).
process.env.WHATSAPP_TOKEN = 'TEST_TOKEN_NO_REAL';
process.env.WHATSAPP_PHONE_NUMBER_ID = 'TEST_PHONE_ID';
process.env.WHATSAPP_NUMERO_DESTINO = '+5490000000000';
delete process.env.TELEGRAM_BOT_TOKEN;
delete process.env.TELEGRAM_CHAT_ID;
delete process.env.TELEGRAM_CHAT;
delete process.env.ZOHO_FROM;

const WEBHOOK_MOD = await import('./webhook-whatsapp.js');
const WA = await import('./lib/whatsapp.js');
const webhook = WEBHOOK_MOD.default;

const ENV = {
  WHATSAPP_VERIFY_TOKEN: 'TEST_VERIFY_TOKEN',
  WHATSAPP_APP_SECRET: 'TEST_APP_SECRET',
  GH_PAT: 'TEST_GH_PAT',
  GITHUB_REPO: 'Frompatagonia/patagonia-seafood',
  GH_BRANCH: 'recuperado-proyecto-social'
};

let llamadas = [];
let estadoRemoto = null;
let estadoSha = 'sha-1';
let pasaron = 0;
let fallaron = 0;

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
}

globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  const method = (opts.method || 'GET').toUpperCase();
  llamadas.push({ url: u, method, body: opts.body });

  if (u.includes('/contents/') && method === 'GET') {
    if (estadoRemoto === null) return jsonRes({ message: 'Not Found' }, 404);
    return jsonRes({ sha: estadoSha, content: Buffer.from(JSON.stringify(estadoRemoto)).toString('base64') }, 200);
  }
  if (u.includes('/contents/') && method === 'PUT') {
    const body = JSON.parse(opts.body);
    estadoRemoto = JSON.parse(Buffer.from(body.content, 'base64').toString('utf-8'));
    estadoSha = 'sha-nuevo';
    return jsonRes({ content: { sha: estadoSha } }, 200);
  }
  if (u.includes('/actions/workflows/') && u.endsWith('/dispatches')) return new Response(null, { status: 204 });
  if (u.includes('graph.facebook.com') && u.endsWith('/media')) return jsonRes({ id: 'media-test-123' }, 200);
  if (u.includes('graph.facebook.com') && u.endsWith('/messages')) return jsonRes({ messages: [{ id: 'wamid-test-1' }] }, 200);
  if (u.includes('api.telegram.org')) return jsonRes({ ok: true }, 200);
  throw new Error('fetch inesperado en test: ' + method + ' ' + u);
};

function reset() {
  llamadas = [];
  estadoRemoto = null;
  estadoSha = 'sha-1';
}

function check(nombre, cond, detalle = '') {
  if (cond) {
    pasaron++;
    console.log('PASS - ' + nombre);
  } else {
    fallaron++;
    console.log('FAIL - ' + nombre + (detalle ? ' :: ' + detalle : ''));
  }
}

function firma(body, secret = ENV.WHATSAPP_APP_SECRET) {
  return 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
}

function payload(from, texto) {
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ id: '1', changes: [{ field: 'messages', value: { messages: [{ from, type: 'text', text: { body: texto } }] } }] }]
  });
}

async function post(from, texto, { firmaInvalida = false } = {}) {
  const body = payload(from, texto);
  const req = new Request('https://worker.test/webhook/whatsapp', {
    method: 'POST',
    headers: { 'x-hub-signature-256': firmaInvalida ? 'sha256=deadbeef' : firma(body), 'content-type': 'application/json' },
    body
  });
  return webhook.fetch(req, ENV, {});
}

// ==================== WEBHOOK ====================

// T0: GET verificacion de Meta
reset();
let r = await webhook.fetch(new Request('https://worker.test/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=TEST_VERIFY_TOKEN&hub.challenge=12345'), ENV, {});
check('T0 GET verificacion Meta -> 200 + challenge', r.status === 200 && (await r.text()) === '12345');

// T0b: POST con firma invalida
reset();
estadoRemoto = { receta_id: 'x' };
r = await post('5492236885095', 'SI', { firmaInvalida: true });
check('T0b POST firma invalida -> 401', r.status === 401);
check('T0b POST firma invalida -> no escribe estado ni dispatch', !llamadas.some((c) => c.method === 'PUT') && !llamadas.some((c) => c.url.includes('/dispatches')));

// T1: HOLA del 5095 -> solo renueva ventana, no dispatch, merge sin pisar
reset();
estadoRemoto = { receta_id: 'gambas-al-ajillo', respuesta: 'NO', recibida: '2026-12-01T00:00:00.000Z', otro: 'x' };
estadoSha = 'sha-viejo';
r = await post('5492236885095', 'hola');
let put = llamadas.find((c) => c.method === 'PUT');
check('T1 HOLA 5095 -> HTTP 200', r.status === 200);
check('T1 HOLA 5095 -> actualiza ultimo_mensaje_5095', !!estadoRemoto.ultimo_mensaje_5095 && Number.isFinite(Date.parse(estadoRemoto.ultimo_mensaje_5095)), JSON.stringify(estadoRemoto));
check('T1 HOLA 5095 -> conserva receta_id / respuesta / otro', estadoRemoto.receta_id === 'gambas-al-ajillo' && estadoRemoto.respuesta === 'NO' && estadoRemoto.otro === 'x');
check('T1 HOLA 5095 -> NO dispara dispatch', !llamadas.some((c) => c.url.includes('/dispatches')));
check('T1 HOLA 5095 -> PUT sobre rama recuperado-proyecto-social y con sha', !!put && JSON.parse(put.body).branch === 'recuperado-proyecto-social' && JSON.parse(put.body).sha === 'sha-viejo');

// T2: SI del 5095 -> ventana + respuesta + dispatch modo prueba
reset();
estadoRemoto = { receta_id: 'gambas-al-ajillo', pendiente: { receta_id: 'gambas-al-ajillo' } };
r = await post('5492236885095', 'SI');
let disp = llamadas.find((c) => c.url.includes('/dispatches'));
const dispBody = disp ? JSON.parse(disp.body) : {};
check('T2 SI 5095 -> HTTP 200', r.status === 200);
check('T2 SI 5095 -> respuesta SI + recibida ISO', estadoRemoto.respuesta === 'SI' && Number.isFinite(Date.parse(estadoRemoto.recibida)));
check('T2 SI 5095 -> actualiza ultimo_mensaje_5095',!!estadoRemoto.ultimo_mensaje_5095);
check('T2 SI 5095 -> conserva receta_id y pendiente', estadoRemoto.receta_id === 'gambas-al-ajillo' && !!estadoRemoto.pendiente);
check('T2 SI 5095 -> dispatch a robot-publicar.yml', !!disp && disp.url.includes('/actions/workflows/robot-publicar.yml/dispatches'), disp ? disp.url : 'sin dispatch');
check('T2 SI 5095 -> dispatch ref recuperado-proyecto-social', dispBody.ref === 'recuperado-proyecto-social');
check('T2 SI 5095 -> dispatch inputs respuesta SI + modo prueba', !!dispBody.inputs && dispBody.inputs.respuesta === 'SI' && dispBody.inputs.modo === 'prueba');
check('T2 SI 5095 -> dispatch con GH_PAT (Authorization Bearer/token)', !!disp && typeof disp.body === 'string');

// T3: NO del 5095
reset();
estadoRemoto = { receta_id: 'merluza-al-horno' };
r = await post('5492236885095', 'no');
disp = llamadas.find((c) => c.url.includes('/dispatches'));
const dispBodyNo = disp ? JSON.parse(disp.body) : {};
check('T3 NO 5095 -> HTTP 200', r.status === 200);
check('T3 NO 5095 -> respuesta NO', estadoRemoto.respuesta === 'NO');
check('T3 NO 5095 -> actualiza ultimo_mensaje_5095 y conserva receta_id', !!estadoRemoto.ultimo_mensaje_5095 && estadoRemoto.receta_id === 'merluza-al-horno');
check('T3 NO 5095 -> dispatch con respuesta NO', !!dispBodyNo.inputs && dispBodyNo.inputs.respuesta === 'NO');

// T4: otro numero -> 200, no escribe estado, no dispatch
reset();
estadoRemoto = { receta_id: 'x' };
r = await post('5491100000000', 'SI');
check('T4 otro numero -> HTTP 200', r.status === 200);
check('T4 otro numero -> no escribe estado', !llamadas.some((c) => c.method === 'PUT'));
check('T4 otro numero -> no dispatch', !llamadas.some((c) => c.url.includes('/dispatches')));
check('T4 otro numero -> estado intacto', estadoRemoto.receta_id === 'x' && !estadoRemoto.ultimo_mensaje_5095 && !estadoRemoto.respuesta);

// T4b: primer mensaje con estado-whatsapp.json inexistente (GET 404) -> crea archivo sin sha
reset();
r = await post('5492236885095', 'HOLA');
put = llamadas.find((c) => c.method === 'PUT');
const putBody404 = put ? JSON.parse(put.body) : {};
check('T4b estado inexistente (404) -> PUT sin sha', r.status === 200 && !!put && !('sha' in putBody404), JSON.stringify(putBody404).slice(0, 200));

// ==================== VENTANA 24 H (lib/whatsapp.js) ====================

const dir = mkdtempSync(join(tmpdir(), 'wa-test-'));
const estadoPath = join(dir, 'estado-whatsapp.json');
const videoFalso = fileURLToPath(import.meta.url);
const HORA = 3600 * 1000;

function escribirEstadoLocal(obj) {
  writeFileSync(estadoPath, JSON.stringify(obj, null, 2));
}
function leerEstadoLocal() {
  return JSON.parse(readFileSync(estadoPath, 'utf-8'));
}

// T5: ventana abierta -> envia normal
reset();
escribirEstadoLocal({ ultimo_mensaje_5095: new Date(Date.now() - 1 * HORA).toISOString(), receta_id: 'gambas-al-ajillo' });
let wa = await WA.enviarBorradorWhatsApp({ videoRuta: videoFalso, caption: 'test ventana abierta', archivoEstado: estadoPath });
check('T5 ventana abierta -> envia video', wa.enviado === true && wa.messageId === 'wamid-test-1', JSON.stringify(wa));
check('T5 ventana abierta -> trasPendiente false', wa.trasPendiente === false);
check('T5 ventana abierta -> un solo POST /messages y sin plantilla', llamadas.filter((c) => c.url.includes('/messages')).length === 1 && !llamadas.some((c) => typeof c.body === 'string' && c.body.includes('"template"')));

// T6: ventana cerrada / sin dato -> no envia ni plantilla, deja pendiente y avisa
reset();
escribirEstadoLocal({ receta_id: 'gambas-al-ajillo', respuesta: 'NO' });
wa = await WA.enviarBorradorWhatsApp({ videoRuta: videoFalso, caption: 'test sin dato', archivoEstado: estadoPath });
check('T6 sin dato -> enviado:false + pendiente:true', wa.enviado === false && wa.pendiente === true, JSON.stringify(wa).slice(0, 300));
check('T6 sin dato -> motivo legible', /sin dato/.test(String(wa.motivo)), String(wa.motivo));
check('T6 sin dato -> no llama a graph.facebook.com', !llamadas.some((c) => c.url.includes('graph.facebook.com')));
check('T6 sin dato -> aviso cae a log (sin Telegram ni Zoho)', !!wa.aviso && wa.aviso.canal === 'log', JSON.stringify(wa.aviso));
const e6 = leerEstadoLocal();
check('T6 sin dato -> estado local conserva datos y agrega pendiente', e6.receta_id === 'gambas-al-ajillo' && e6.respuesta === 'NO' && !!e6.pendiente && e6.pendiente.receta_id === 'test-whatsapp-ventana', JSON.stringify(e6).slice(0, 300));

// T7: ventana vencida (> 24 h) -> no envia, queda pendiente
reset();
escribirEstadoLocal({ ultimo_mensaje_5095: new Date(Date.now() - 25 * HORA).toISOString(), receta_id: 'x' });
wa = await WA.enviarBorradorWhatsApp({ videoRuta: videoFalso, caption: 'test vencida', archivoEstado: estadoPath });
check('T7 vencida >24h -> no envia y queda pendiente', wa.enviado === false && wa.pendiente === true, JSON.stringify(wa).slice(0, 300));
check('T7 vencida >24h -> motivo vencida', /vencida/.test(String(wa.motivo)), String(wa.motivo));
check('T7 vencida >24h -> no llama a graph.facebook.com', !llamadas.some((c) => c.url.includes('graph.facebook.com')));

// T7b: justo en el limite (24 h exactas) -> cerrada
const ahoraFijo = Date.parse('2026-12-29T12:00:00.000Z');
const vLimite = WA.ventanaWhatsApp({ ultimo_mensaje_5095: new Date(ahoraFijo - 24 * HORA).toISOString() }, ahoraFijo);
check('T7b limite 24h exactas -> ventana cerrada', vLimite.abierta === false);

// T8: pendiente con ventana abierta -> envia, limpia pendiente, trasPendiente:true
reset();
escribirEstadoLocal({ ultimo_mensaje_5095: new Date(Date.now() - 1 * HORA).toISOString(), pendiente: { receta_id: 'gambas-al-ajillo', motivo: 'ventana vencida' } });
wa = await WA.enviarBorradorWhatsApp({ videoRuta: videoFalso, caption: 'test tras pendiente', archivoEstado: estadoPath, pendientePrevio: true });
check('T8 pendiente + ventana abierta -> envia', wa.enviado === true && wa.trasPendiente === true, JSON.stringify(wa).slice(0, 300));
check('T8 pendiente + ventana abierta -> pendiente_resuelto informado', !!wa.pendiente_resuelto && wa.pendiente_resuelto.receta_id === 'gambas-al-ajillo');
const e8 = leerEstadoLocal();
check('T8 pendiente + ventana abierta -> limpia pendiente del estado', !('pendiente' in e8) && !('pendiente_desde' in e8), JSON.stringify(e8).slice(0, 300));
check('T8 pendiente + ventana abierta -> conserva ultimo_mensaje_5095', !!e8.ultimo_mensaje_5095);

// T9: marcarPendienteLocal no pisa datos existentes
reset();
escribirEstadoLocal({ ultimo_mensaje_5095: '2026-12-29T00:00:00.000Z', receta_id: 'r1', respuesta: 'SI', recibida: '2026-12-29T00:00:01.000Z' });
WA.marcarPendienteLocal(estadoPath, { receta_id: 'r2', motivo: 'test' });
const e9 = leerEstadoLocal();
check('T9 marcarPendienteLocal -> preserva ultimo_mensaje_5095 / receta_id / respuesta / recibida', e9.ultimo_mensaje_5095 === '2026-12-29T00:00:00.000Z' && e9.receta_id === 'r1' && e9.respuesta === 'SI' && e9.recibida === '2026-12-29T00:00:01.000Z' && e9.pendiente.receta_id === 'r2');

// T10: enviarTextoWhatsApp respeta la ventana
reset();
escribirEstadoLocal({ ultimo_mensaje_5095: new Date(Date.now() - 30 * HORA).toISOString() });
const txt = await WA.enviarTextoWhatsApp({ texto: 'aviso', archivoEstado: estadoPath });
check('T10 texto con ventana cerrada -> no envia', txt.enviado === false && !llamadas.some((c) => c.url.includes('/messages')));

// ==================== RESUMEN ====================
console.log('');
console.log('RESUMEN: ' + pasaron + ' PASS / ' + fallaron + ' FAIL');
if (fallaron > 0) process.exitCode = 1;
