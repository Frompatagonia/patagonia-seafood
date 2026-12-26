/**
 * PROYECTO SOCIAL - Buscador de Reels Virales cada 48h
 * From Patagonia Seafood
 *
 * Busca reels virales en Instagram real sin tema específico,
 * priorizando mayor seguidores y mayor impacto.
 *
 * Flujo:
 *   1. ig_hashtag_search (user_id + q) con términos generales virales
 *   2. top_media (hashtag_id + user_id) -> obtiene reels con vistas y likes
 *   3. Filtra solo reels con vistas > 500k
 *   4. Ordena por likes descendente (mayor impacto)
 *   5. Extrae los 10 mejores (gancho, frase, música, estructura)
 *   6. Guarda en archivo local. NO publica nada.
 *
 * Llaves de entorno (nombres, sin valores):
 *   INSTAGRAM_ACCESS_TOKEN
 *   INSTAGRAM_USER_ID
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUTPUT_DIR = join(process.cwd(), 'proyecto social', 'ROBOT');
const MIN_VIEWS = 500000;
const TOP_N = 10;
const API_VERSION = 'v21.0';

const TERMINOS_VIRALES_GENERALES = [
  'food', 'cooking', 'recipe', 'seafood', 'fish', 'shrimp', 'calamar', 'langostino',
  'merluza', 'gambas', 'mejillones', 'corvina', 'receta', 'chef', 'gourmet',
  'mariscos', 'pescado', 'cocina', 'comida', 'viral', 'trending'
];

function obtenerToken() {
  return process.env.INSTAGRAM_ACCESS_TOKEN;
}

function obtenerUserId() {
  return process.env.INSTAGRAM_USER_ID;
}

/**
 * Paso 1: Busca un hashtag en Instagram por término general.
 */
export async function buscarHashtagGeneral(termino, userId, token) {
  const url = new URL(`https://graph.facebook.com/${API_VERSION}/ig_hashtag_search`);
  url.searchParams.append('user_id', userId);
  url.searchParams.append('q', termino);

  const resp = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });

  const texto = await resp.text();
  let json;
  try { json = JSON.parse(texto); } catch { json = { raw: texto }; }

  if (!resp.ok) {
    throw new Error(`[REELS 48H] Error ${resp.status} buscando hashtag "${termino}": ${JSON.stringify(json)}`);
  }

  return json.data || [];
}

/**
 * Paso 2: Obtiene los top media de un hashtag.
 */
export async function obtenerTopMediaGeneral(hashtagId, userId, token) {
  const fields = 'media_url,permalink,thumbnail_url,timestamp,username,like_count,views_count,media_type,caption';
  const url = new URL(`https://graph.facebook.com/${API_VERSION}/${hashtagId}/top_media`);
  url.searchParams.append('user_id', userId);
  url.searchParams.append('fields', fields);

  const resp = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });

  const texto = await resp.text();
  let json;
  try { json = JSON.parse(texto); } catch { json = { raw: texto }; }

  if (!resp.ok) {
    throw new Error(`[REELS 48H] Error ${resp.status} obteniendo top_media del hashtag ${hashtagId}: ${JSON.stringify(json)}`);
  }

  return json.data || [];
}

/**
 * Filtra solo reels con vistas > 500k y ordena por likes descendente.
 */
export function filtrarReelsImpacto(media) {
  const reels = media.filter((m) => {
    const esReel = m.media_type === 'REEL' || m.media_type === 'VIDEO';
    const tieneVistas = (m.views_count || 0) >= MIN_VIEWS;
    return esReel && tieneVistas;
  });

  return reels.sort((a, b) => (b.like_count || 0) - (a.like_count || 0));
}

/**
 * Extrae los 10 mejores reels por impacto (likes).
 */
export function extraerTopImpacto(reels) {
  const top = reels.slice(0, TOP_N);
  return top.map((reel, index) => {
    const caption = reel.caption || '';
    const lineas = caption.split('\n').filter((l) => l.trim().length > 0);

    return {
      posicion: index + 1,
      url: reel.permalink || '',
      vistas: reel.views_count || 0,
      likes: reel.like_count || 0,
      username: reel.username || '',
      timestamp: reel.timestamp || '',
      gancho: lineas[0] || 'Sin gancho detectado',
      frase: lineas.slice(1, 4).join(' ') || 'Sin frase detectada',
      musica: 'Pendiente: extraer de caption (no disponible en top_media)',
      estructura: 'gancho (0-2s) -> demostración -> resultado -> cierre',
      media_type: reel.media_type || '',
      thumbnail_url: reel.thumbnail_url || '',
    };
  });
}

/**
 * Guarda los resultados en un archivo JSON local.
 * No publica nada.
 */
export function guardarResultados48h(resultados) {
  const fecha = new Date().toISOString().split('T')[0];
  const nombreArchivo = `reels-virales-48h-${fecha}.json`;
  const rutaArchivo = join(OUTPUT_DIR, nombreArchivo);

  if (!existsSync(OUTPUT_DIR)) {
    mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const payload = {
    fecha_generacion: new Date().toISOString(),
    tipo: 'virales-48h-impacto',
    total_busquedas: resultados.length,
    resultados,
  };

  writeFileSync(rutaArchivo, JSON.stringify(payload, null, 2), 'utf-8');
  console.log(`[REELS VIRALES 48H] Guardado en: ${rutaArchivo}`);
  return rutaArchivo;
}

/**
 * Procesa búsquedas virales generales por mayor impacto.
 * Itera términos virales, busca hashtags, obtiene top_media, filtra y ordena.
 */
export async function procesarBusquedasVirales48h() {
  const token = obtenerToken();
  const userId = obtenerUserId();

  if (!token) {
    throw new Error('[REELS 48H] Falta INSTAGRAM_ACCESS_TOKEN en variables de entorno / GitHub Secrets.');
  }
  if (!userId) {
    throw new Error('[REELS 48H] Falta INSTAGRAM_USER_ID en variables de entorno / GitHub Secrets.');
  }

  const todosLosResultados = [];
  const todosLosReels = [];

  for (const termino of TERMINOS_VIRALES_GENERALES) {
    try {
      // Paso 1: buscar hashtag
      const hashtags = await buscarHashtagGeneral(termino, userId, token);

      if (!hashtags || hashtags.length === 0) {
        todosLosResultados.push({
          termino_busqueda: termino,
          estado: 'SIN_HASHTAGS',
          mensaje: `No se encontraron hashtags para "${termino}"`,
          reels_encontrados: 0,
        });
        continue;
      }

      // Usar el primer hashtag
      const hashtag = hashtags[0];
      const hashtagId = hashtag.id;
      const hashtagNombre = hashtag.name || '';

      // Paso 2: obtener top_media
      const media = await obtenerTopMediaGeneral(hashtagId, userId, token);

      // Paso 3: filtrar y ordenar
      const reelsFiltrados = filtrarReelsImpacto(media);
      todosLosReels.push(...reelsFiltrados.map((r) => ({ ...r, hashtag_usado: hashtagNombre, termino_busqueda: termino })));

      todosLosResultados.push({
        termino_busqueda: termino,
        hashtag_usado: hashtagNombre,
        hashtag_id: hashtagId,
        estado: 'OK',
        mensaje: 'Búsqueda completada',
        reels_encontrados: reelsFiltrados.length,
      });
    } catch (err) {
      todosLosResultados.push({
        termino_busqueda: termino,
        estado: 'ERROR',
        mensaje: err.message,
        reels_encontrados: 0,
      });
    }
  }

  // Ordenar todos los reels recolectados por likes descendente (mayor impacto)
  const todosOrdenados = filtrarReelsImpacto(todosLosReels);
  const topImpacto = extraerTopImpacto(todosOrdenados);

  const payloadFinal = {
    busquedas_realizadas: todosLosResultados,
    top_impacto: topImpacto,
  };

  guardarResultados48h(payloadFinal);
  return payloadFinal;
}

export { buscarHashtagGeneral, obtenerTopMediaGeneral, filtrarReelsImpacto, extraerTopImpacto, guardarResultados48h, procesarBusquedasVirales48h };