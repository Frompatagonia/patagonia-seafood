#!/usr/bin/env node
/**
 * TEST DRY-RUN de la ruta en la API de GitHub de lib/estado-whatsapp.js
 * (sin red real y sin secrets reales: fetch mockeado, GH_PAT = TEST_GH_PAT).
 *
 * Verifica que la ruta se arme como
 *   proyecto%20social/ROBOT/estado-whatsapp.json
 * (espacios escapados, barras "/" intactas, sin %2F).
 *
 * Uso: node "proyecto social/ROBOT/test-estado-whatsapp-ruta.mjs"
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.env.GH_REPO = 'Frompatagonia/patagonia-seafood';
process.env.GH_PAT = 'TEST_GH_PAT';
process.env.GH_BRANCH = 'recuperado-proyecto-social';

const ESPERADA = '/repos/Frompatagonia/patagonia-seafood/contents/proyecto%20social/ROBOT/estado-whatsapp.json';

let llamadas = [];
let estadoRemoto = null;
let shaRemoto = 'sha-test-1';
let pasaron = 0;
let fallaron = 0;

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
}

globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  const method = (opts.method || 'GET').toUpperCase();
  llamadas.push({ url: u, method, body: opts.body });

  if (method === 'GET') {
    if (estadoRemoto === null) return jsonRes({ message: 'Not Found' }, 404);
    return jsonRes({ sha: shaRemoto, content: Buffer.from(JSON.stringify(estadoRemoto)).toString('base64') }, 200);
  }
  if (method === 'PUT') {
    const body = JSON.parse(opts.body);
    estadoRemoto = JSON.parse(Buffer.from(body.content, 'base64').toString('utf-8'));
    shaRemoto = 'sha-nuevo';
    return jsonRes({ content: { sha: shaRemoto } }, 200);
  }
  throw new Error('fetch inesperado en test: ' + method + ' ' + u);
};

function reset() {
  llamadas = [];
  estadoRemoto = null;
  shaRemoto = 'sha-test-1';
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

const M = await import('./lib/estado-whatsapp.js');

// T1: pathSeguro()
check('T1 pathSeguro() conserva las barras y escapa el espacio', M.pathSeguro() === 'proyecto%20social/ROBOT/estado-whatsapp.json', M.pathSeguro());
check('T1 pathSeguro() no genera %2F', !M.pathSeguro().includes('%2F'));

// T2: el codigo fuente ya no arma la URL con encodeURIComponent(STATE_PATH)
// (se busca el patron real del bug: /contents/${encodeURIComponent(STATE_PATH)})
const src = readFileSync(fileURLToPath(new URL('./lib/estado-whatsapp.js', import.meta.url)), 'utf-8');
check('T2 fuente sin /contents/${encodeURIComponent(STATE_PATH)}', !src.includes('/contents/${encodeURIComponent(STATE_PATH)}'));
check('T2 fuente usa pathSeguro() en contents', (src.match(/\/contents\/\$\{pathSeguro\(\)\}/g) || []).length === 2, 'apariciones=' + (src.match(/\/contents\/\$\{pathSeguro\(\)\}/g) || []).length);

// T3: leerEstado() cuando el archivo no existe (404) -> null y URL correcta
reset();
let res = await M.leerEstado();
let get = llamadas.find((c) => c.method === 'GET');
check('T3 leerEstado() sin archivo -> null', res === null);
check('T3 leerEstado() URL con ruta correcta y ref de rama', !!get && get.url === 'https://api.github.com' + ESPERADA + '?ref=recuperado-proyecto-social', get ? get.url : 'sin GET');
check('T3 leerEstado() URL sin %2F', !!get && !get.url.includes('%2F'));

// T4: leerEstado() con datos de ventana 24 h
reset();
estadoRemoto = { ultimo_mensaje_5095: '2026-12-29T10:00:00.000Z', receta_id: 'gambas-al-ajillo', respuesta: 'SI' };
res = await M.leerEstado();
check('T4 leerEstado() devuelve el JSON del estado', !!res && res.ultimo_mensaje_5095 === '2026-12-29T10:00:00.000Z' && res.receta_id === 'gambas-al-ajillo' && res.respuesta === 'SI', JSON.stringify(res));

// T5: escribirEstado() sobre archivo existente -> PUT con sha y ruta correcta
reset();
estadoRemoto = { ultimo_mensaje_5095: '2026-12-29T10:00:00.000Z' };
await M.escribirEstado('SI', 'gambas-al-ajillo');
let put = llamadas.find((c) => c.method === 'PUT');
let putBody = put ? JSON.parse(put.body) : {};
check('T5 escribirEstado() PUT con ruta correcta', !!put && put.url === 'https://api.github.com' + ESPERADA, put ? put.url : 'sin PUT');
check('T5 escribirEstado() PUT sin %2F', !!put && !put.url.includes('%2F'));
check('T5 escribirEstado() body con branch y sha', putBody.branch === 'recuperado-proyecto-social' && putBody.sha === 'sha-test-1', JSON.stringify({ branch: putBody.branch, sha: putBody.sha }));
check('T5 escribirEstado() contenido guardado', !!estadoRemoto && estadoRemoto.respuesta === 'SI' && estadoRemoto.receta_id === 'gambas-al-ajillo');

// T6: escribirEstado() cuando el archivo no existe -> PUT sin sha
reset();
await M.escribirEstado('NO', null);
put = llamadas.find((c) => c.method === 'PUT');
putBody = put ? JSON.parse(put.body) : {};
check('T6 escribirEstado() archivo inexistente -> PUT sin sha', !!put && !('sha' in putBody), JSON.stringify(Object.keys(putBody)));
check('T6 escribirEstado() contenido guardado', estadoRemoto && estadoRemoto.respuesta === 'NO');

// T7: rama por defecto cuando GH_BRANCH no esta definida
delete process.env.GH_BRANCH;
reset();
const M2 = await import('./lib/estado-whatsapp.js?branch-default');
await M2.leerEstado();
get = llamadas.find((c) => c.method === 'GET');
check('T7 GH_BRANCH ausente -> ref recuperado-proyecto-social', !!get && get.url.includes('?ref=recuperado-proyecto-social'), get ? get.url : 'sin GET');
check('T7 GH_BRANCH ausente -> ruta correcta', !!get && get.url.includes(ESPERADA));

console.log('');
console.log('RESUMEN: ' + pasaron + ' PASS / ' + fallaron + ' FAIL');
if (fallaron > 0) process.exitCode = 1;
