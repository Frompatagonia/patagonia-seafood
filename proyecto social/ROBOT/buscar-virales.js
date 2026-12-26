#!/usr/bin/env node
/**
 * PROYECTO SOCIAL - BUSCADORES VIRALES (entrypoint) — VERSION WEB ABIERTA
 * SIN API de Instagram / SIN Meta / SIN App Review.
 *
 * Busca tendencias web de recetas y pescados en internet abierto
 * (Google News RSS + Bing News RSS) por las 10 ciudades y términos del proyecto.
 * NO publica nada. Guarda los resultados en JSON.
 *
 * Uso: node "proyecto social/ROBOT/buscar-virales.js"  (desde la raiz del repo)
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(process.cwd(), 'proyecto social', 'ROBOT');
const OUT = join(DIR, 'resultado-buscadores.json');
const HOY = new Date().toISOString().slice(0, 10);

const resultado = {
  fecha: new Date().toISOString(),
  modo: 'web abierto (Google News RSS + Bing News RSS) - SIN API de Instagram / SIN Meta',
  virales_48h: { ok: false, busquedas: 0, top_impacto: 0, errores: 0, sin_hashtags: 0, error: null },
  reels_ciudad_pescado: { ok: false, busquedas: 0, reels_encontrados: 0, top3: 0, errores: 0, error: null },
  import_errors: {},
};

const guardar = () => writeFileSync(OUT, JSON.stringify(resultado, null, 2) + '\n', 'utf-8');

let mod = null;
try {
  mod = await import('./lib/buscador-web.js');
  if (typeof mod.procesarTendencias48h !== 'function') throw new Error('procesarTendencias48h no esta exportada');
} catch (e) {
  resultado.import_errors['buscador-web.js'] = String((e && e.message) || e);
  resultado.virales_48h.error = 'IMPORT: ' + String((e && e.stack) || e);
  resultado.reels_ciudad_pescado.error = 'IMPORT: ' + String((e && e.stack) || e);
  console.error('[BUSCADORES] import ERROR:', resultado.import_errors['buscador-web.js']);
  guardar();
}

if (mod) {
  // -------- 1) Tendencias generales (12 terminos) --------
  try {
    const r = await mod.procesarTendencias48h();
    const errores = r.consultas.reduce((a, c) => a + c.errores.length, 0);
    const primerError = r.consultas.flatMap((c) => c.errores)[0] || null;
    resultado.virales_48h = {
      ok: true,
      busquedas: r.consultas.length,
      top_impacto: r.total,
      errores,
      sin_hashtags: 0,
      primer_error: primerError,
      error: null,
    };
    writeFileSync(
      join(DIR, `reels-virales-web-48h-${HOY}.json`),
      JSON.stringify({ fecha_generacion: new Date().toISOString(), tipo: 'web-48h', total: r.total, consultas: r.consultas, resultados: r.items }, null, 2) + '\n',
      'utf-8'
    );
    console.log('[BUSCADORES] 48h web OK. Resultados:', r.total, 'consultas:', r.consultas.length);
  } catch (err) {
    resultado.virales_48h.error = String((err && err.stack) || err);
    console.error('[BUSCADORES] 48h web ERROR:', resultado.virales_48h.error);
  }
  guardar();

  // -------- 2) Tendencias por ciudad y pescado (10 ciudades) --------
  try {
    const r = await mod.procesarTendenciasCiudades();
    const errores = r.por_ciudad.reduce((a, c) => a + c.terminos.reduce((x, t) => x + t.errores.length, 0), 0);
    const conResultados = r.por_ciudad.filter((c) => c.resultados > 0).length;
    resultado.reels_ciudad_pescado = {
      ok: true,
      busquedas: r.por_ciudad.reduce((a, c) => a + c.terminos.length, 0),
      reels_encontrados: r.total,
      top3: conResultados,
      errores,
      primer_error: r.por_ciudad.flatMap((c) => c.terminos).flatMap((t) => t.errores)[0] || null,
      error: null,
    };
    writeFileSync(
      join(DIR, `reels-virales-web-ciudad-pescado-${HOY}.json`),
      JSON.stringify({ fecha_generacion: new Date().toISOString(), tipo: 'web-ciudad-pescado', total: r.total, por_ciudad: r.por_ciudad }, null, 2) + '\n',
      'utf-8'
    );
    console.log('[BUSCADORES] Ciudad/pescado web OK. Resultados:', r.total, 'ciudades con resultados:', conResultados);
  } catch (err) {
    resultado.reels_ciudad_pescado.error = String((err && err.stack) || err);
    console.error('[BUSCADORES] Ciudad/pescado web ERROR:', resultado.reels_ciudad_pescado.error);
  }
  guardar();
}

console.log('[BUSCADORES] Resultado guardado en:', OUT);

if (!resultado.virales_48h.ok && !resultado.reels_ciudad_pescado.ok) {
  console.error('[BUSCADORES] Fallaron los dos buscadores.');
  process.exitCode = 1;
}
