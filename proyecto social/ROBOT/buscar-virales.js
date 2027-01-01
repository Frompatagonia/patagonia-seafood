#!/usr/bin/env node
/**
 * PROYECTO SOCIAL - BUSCADORES VIRALES (entrypoint) - SOLO INSTAGRAM GRAPH API
 * From Patagonia Seafood
 *
 * Ejecuta los dos buscadores:
 *   - lib/buscador-virales-48h.js    -> procesarBusquedasVirales48h()
 *   - lib/buscador-reels-virales.js  -> procesarTodasLasBusquedas()
 * Sin fallback web. No publica nada: solo busca y guarda resultado-buscadores.json.
 *
 * Uso: node 'proyecto social/ROBOT/buscar-virales.js'  (desde la raiz del repo)
 *
 * Variables de entorno: INSTAGRAM_ACCESS_TOKEN, INSTAGRAM_USER_ID
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(process.cwd(), 'proyecto social', 'ROBOT');
const OUT = join(DIR, 'resultado-buscadores.json');

const resultado = {
  fecha: new Date().toISOString(),
  modo: 'Instagram Graph API (top_media) - sin fallback web',
  virales_48h: {
    ok: false, busquedas: 0, ok_count: 0, errores: 0, sin_hashtags: 0,
    total_top_impacto: 0, top_impacto: [], busquedas_realizadas: [], error: null,
  },
  reels_ciudad_pescado: {
    ok: false, busquedas: 0, ok_count: 0, errores: 0, sin_hashtags: 0,
    reels_encontrados: 0, detalle: [], error: null,
  },
  import_errors: {},
};

const guardar = () => writeFileSync(OUT, JSON.stringify(resultado, null, 2) + '\n', 'utf-8');

/**
 * Resumen honesto de un buscador.
 * ok === true SOLO si al menos una busqueda quedo en estado 'OK'.
 * Si ok_count es 0 -> ok false, con el primer mensaje textual de error
 * (o el texto de que ninguna busqueda dio OK).
 */
function resumir(nombre, lista) {
  const busquedas = Array.isArray(lista) ? lista : [];
  const errores = busquedas.filter((b) => b && b.estado === 'ERROR');
  const oks = busquedas.filter((b) => b && b.estado === 'OK').length;
  const sinHashtags = busquedas.filter((b) => b && b.estado === 'SIN_HASHTAGS').length;

  if (oks > 0) {
    return { ok: true, busquedas: busquedas.length, ok_count: oks, errores: errores.length, sin_hashtags: sinHashtags, error: null };
  }
  const primerError = errores.length > 0 ? String(errores[0].mensaje || '') : '';
  return {
    ok: false,
    busquedas: busquedas.length,
    ok_count: 0,
    errores: errores.length,
    sin_hashtags: sinHashtags,
    error: primerError || `[${nombre}] ninguna busqueda dio OK (${busquedas.length} busquedas: ${errores.length} ERROR / ${sinHashtags} SIN_HASHTAGS)`,
  };
}

let mod48h = null;
try {
  mod48h = await import('./lib/buscador-virales-48h.js');
  if (typeof mod48h.procesarBusquedasVirales48h !== 'function') {
    throw new Error('procesarBusquedasVirales48h no esta exportada');
  }
} catch (e) {
  resultado.import_errors['buscador-virales-48h.js'] = String((e && e.message) || e);
  resultado.virales_48h.error = 'IMPORT: ' + String((e && e.message) || e);
  console.error('[BUSCADORES] import ERROR (buscador-virales-48h.js):', resultado.import_errors['buscador-virales-48h.js']);
}

let modCiudad = null;
try {
  modCiudad = await import('./lib/buscador-reels-virales.js');
  if (typeof modCiudad.procesarTodasLasBusquedas !== 'function') {
    throw new Error('procesarTodasLasBusquedas no esta exportada');
  }
} catch (e) {
  resultado.import_errors['buscador-reels-virales.js'] = String((e && e.message) || e);
  resultado.reels_ciudad_pescado.error = 'IMPORT: ' + String((e && e.message) || e);
  console.error('[BUSCADORES] import ERROR (buscador-reels-virales.js):', resultado.import_errors['buscador-reels-virales.js']);
}
guardar();

// -------- 1) Virales 48h (21 terminos generales) --------
if (mod48h) {
  try {
    const payload = await mod48h.procesarBusquedasVirales48h();
    const lista = (payload && payload.busquedas_realizadas) || [];
    const top = (payload && payload.top_impacto) || [];
    resultado.virales_48h = {
      ...resumir('virales_48h', lista),
      top_impacto: top,
      total_top_impacto: top.length,
      busquedas_realizadas: lista,
    };
    console.log('[BUSCADORES] 48h:', resultado.virales_48h.ok_count, 'OK /', resultado.virales_48h.busquedas, 'busquedas - top_impacto:', resultado.virales_48h.total_top_impacto);
  } catch (err) {
    resultado.virales_48h = { ...resultado.virales_48h, ok: false, error: String((err && err.message) || err) };
    console.error('[BUSCADORES] 48h ERROR:', resultado.virales_48h.error);
  }
  guardar();
}

// -------- 2) Ciudad y pescado (10 ciudades) --------
if (modCiudad) {
  try {
    const detalle = await modCiudad.procesarTodasLasBusquedas();
    const lista = Array.isArray(detalle) ? detalle : [];
    resultado.reels_ciudad_pescado = {
      ...resumir('reels_ciudad_pescado', lista),
      reels_encontrados: lista.reduce((a, r) => a + ((r && r.reels_encontrados) || 0), 0),
      detalle: lista,
    };
    console.log('[BUSCADORES] Ciudad/pescado:', resultado.reels_ciudad_pescado.ok_count, 'OK /', resultado.reels_ciudad_pescado.busquedas, 'busquedas - reels:', resultado.reels_ciudad_pescado.reels_encontrados);
  } catch (err) {
    resultado.reels_ciudad_pescado = { ...resultado.reels_ciudad_pescado, ok: false, error: String((err && err.message) || err) };
    console.error('[BUSCADORES] Ciudad/pescado ERROR:', resultado.reels_ciudad_pescado.error);
  }
  guardar();
}

console.log('[BUSCADORES] Resultado guardado en:', OUT);

if (!resultado.virales_48h.ok || !resultado.reels_ciudad_pescado.ok) {
  console.error('[BUSCADORES] FALLO:', resultado.virales_48h.error || resultado.reels_ciudad_pescado.error);
  process.exitCode = 1;
}
