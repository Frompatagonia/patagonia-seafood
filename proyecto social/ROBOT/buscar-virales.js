#!/usr/bin/env node
/**
 * PROYECTO SOCIAL - BUSCADORES VIRALES (entrypoint)
 * Corre los dos buscadores de forma independiente: si uno falla, el otro sigue igual.
 * NO publica nada. Solo busca y guarda los resultados (JSON) en esta carpeta.
 *
 * Uso: node "proyecto social/ROBOT/buscar-virales.js"  (desde la raiz del repo)
 *
 * Env:
 *   INSTAGRAM_ACCESS_TOKEN
 *   INSTAGRAM_USER_ID
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { procesarBusquedasVirales48h } from './lib/buscador-virales-48h.js';
import { procesarTodasLasBusquedas } from './lib/buscador-reels-virales.js';

const OUT = join(process.cwd(), 'proyecto social', 'ROBOT', 'resultado-buscadores.json');

const resultado = {
  fecha: new Date().toISOString(),
  virales_48h: { ok: false, top_impacto: 0, busquedas: 0, errores: 0, sin_hashtags: 0, error: null },
  reels_ciudad_pescado: { ok: false, busquedas: 0, reels_encontrados: 0, top3: 0, errores: 0, error: null },
};

// ---------------- 1) Buscador de virales cada 48h ----------------
try {
  const payload = await procesarBusquedasVirales48h();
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
  resultado.virales_48h.error = String((err && err.message) || err);
  console.error('[BUSCADORES] 48h ERROR:', resultado.virales_48h.error);
}

// ---------------- 2) Buscador por ciudad y pescado ----------------
try {
  const res = await procesarTodasLasBusquedas();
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
  resultado.reels_ciudad_pescado.error = String((err && err.message) || err);
  console.error('[BUSCADORES] Ciudad/pescado ERROR:', resultado.reels_ciudad_pescado.error);
}

writeFileSync(OUT, JSON.stringify(resultado, null, 2) + '\n', 'utf-8');
console.log('[BUSCADORES] Resultado guardado en:', OUT);

if (!resultado.virales_48h.ok && !resultado.reels_ciudad_pescado.ok) {
  console.error('[BUSCADORES] Fallaron los dos buscadores.');
  process.exitCode = 1;
}
