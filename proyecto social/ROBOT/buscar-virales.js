#!/usr/bin/env node
/**
 * PROYECTO SOCIAL - BUSCADORES VIRALES (entrypoint)
 * Corre los dos buscadores de forma independiente: si uno falla, el otro sigue igual.
 * NO publica nada. Solo busca y guarda los resultados (JSON) en esta carpeta.
 *
 * [FIX 2026-12-26] imports DINAMICOS dentro de try/catch: si un módulo no carga,
 * el error exacto queda escrito en resultado-buscadores.json (antes, un error de import
 * mataba el proceso antes de escribir el JSON y no se veía nada).
 *
 * Uso: node "proyecto social/ROBOT/buscar-virales.js"  (desde la raiz del repo)
 * Env: INSTAGRAM_ACCESS_TOKEN, INSTAGRAM_USER_ID
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = join(process.cwd(), 'proyecto social', 'ROBOT', 'resultado-buscadores.json');

const resultado = {
  fecha: new Date().toISOString(),
  virales_48h: { ok: false, top_impacto: 0, busquedas: 0, errores: 0, sin_hashtags: 0, error: null },
  reels_ciudad_pescado: { ok: false, busquedas: 0, reels_encontrados: 0, top3: 0, errores: 0, error: null },
  import_errors: {},
};

const guardar = () => writeFileSync(OUT, JSON.stringify(resultado, null, 2) + '\n', 'utf-8');

// ---------------- 1) Buscador de virales cada 48h ----------------
let fn48 = null;
try {
  const m = await import('./lib/buscador-virales-48h.js');
  fn48 = m.procesarBusquedasVirales48h;
  if (typeof fn48 !== 'function') throw new Error('procesarBusquedasVirales48h no esta exportada');
} catch (e) {
  resultado.import_errors['buscador-virales-48h.js'] = String((e && e.message) || e);
  resultado.virales_48h.error = 'IMPORT: ' + String((e && e.stack) || e);
  console.error('[BUSCADORES] import 48h ERROR:', resultado.import_errors['buscador-virales-48h.js']);
  guardar();
}

if (fn48) {
  try {
    const payload = await fn48();
    const top = (payload && payload.top_impacto) || [];
    const busquedas = (payload && payload.busquedas_realizadas) || [];
    resultado.virales_48h = {
      ok: true,
      top_impacto: top.length,
      busquedas: busquedas.length,
      errores: busquedas.filter((b) => b.estado === 'ERROR').length,
      sin_hashtags: busquedas.filter((b) => b.estado === 'SIN_HASHTAGS').length,
      primer_error: (busquedas.find((b) => b.estado === 'ERROR') || {}).mensaje || null,
      error: null,
    };
    console.log('[BUSCADORES] 48h OK. Top impacto:', top.length);
  } catch (err) {
    resultado.virales_48h.error = String((err && err.stack) || err);
    console.error('[BUSCADORES] 48h ERROR:', resultado.virales_48h.error);
  }
  guardar();
}

// ---------------- 2) Buscador por ciudad y pescado ----------------
let fnCiudad = null;
try {
  const m2 = await import('./lib/buscador-reels-virales.js');
  fnCiudad = m2.procesarTodasLasBusquedas;
  if (typeof fnCiudad !== 'function') throw new Error('procesarTodasLasBusquedas no esta exportada');
} catch (e) {
  resultado.import_errors['buscador-reels-virales.js'] = String((e && e.message) || e);
  resultado.reels_ciudad_pescado.error = 'IMPORT: ' + String((e && e.stack) || e);
  console.error('[BUSCADORES] import ciudad ERROR:', resultado.import_errors['buscador-reels-virales.js']);
  guardar();
}

if (fnCiudad) {
  try {
    const res = await fnCiudad();
    const lista = Array.isArray(res) ? res : [];
    resultado.reels_ciudad_pescado = {
      ok: true,
      busquedas: lista.length,
      reels_encontrados: lista.reduce((acc, r) => acc + (r.reels_encontrados || 0), 0),
      top3: lista.reduce((acc, r) => acc + ((r.top3 && r.top3.length) || 0), 0),
      errores: lista.filter((r) => r.estado === 'ERROR').length,
      primer_error: (lista.find((r) => r.estado === 'ERROR') || {}).mensaje || null,
      error: null,
    };
    console.log('[BUSCADORES] Ciudad/pescado OK. Reels encontrados:', resultado.reels_ciudad_pescado.reels_encontrados);
  } catch (err) {
    resultado.reels_ciudad_pescado.error = String((err && err.stack) || err);
    console.error('[BUSCADORES] Ciudad/pescado ERROR:', resultado.reels_ciudad_pescado.error);
  }
  guardar();
}

guardar();
console.log('[BUSCADORES] Resultado guardado en:', OUT);

if (!resultado.virales_48h.ok && !resultado.reels_ciudad_pescado.ok) {
  console.error('[BUSCADORES] Fallaron los dos buscadores.');
  process.exitCode = 1;
}
