/**
 * PROYECTO SOCIAL - Buscador de Reels Virales por Ciudad y Pescado
 * From Patagonia Seafood
 *
 * Busca reels virales de cocina/comidas/recetas de pescado en Instagram real
 * por ciudad y por pescado, usando Instagram Graph API.
 *
 * Flujo:
 *   1. ig_hashtag_search (user_id + q) -> obtiene hashtag_id
 *   2. top_media (hashtag_id + user_id) -> obtiene reels con vistas y likes
 *   3. Filtra solo reels con vistas > 500k
 *   4. Ordena por likes descendente
 *   5. Extrae los 3 mejores (gancho, frase, música, estructura)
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
const TOP_N = 3;
const API_VERSION = 'v21.0';

const CIUDADES = [
  { ciudad: 'Tokio', terminos: ['langostino Tokio', 'ebi Tokio', 'merluza Tokio', 'calamar Tokio', 'ika Tokio'] },
  { ciudad: 'Bangkok', terminos: ['langostino Bangkok', 'shrimp Bangkok', 'merluza Bangkok', 'calamar Bangkok'] },
  { ciudad: 'Nueva York', terminos: ['shrimp New York', 'langostino New York', 'merluza New York', 'calamar New York'] },
  { ciudad: 'Los Ángeles', terminos: ['shrimp Los Angeles', 'langostino Los Angeles', 'merluza Los Angeles', 'calamar Los Angeles'] },
  { ciudad: 'Madrid', terminos: ['langostino Madrid', 'merluza Madrid', 'calamar Madrid'] },
  { ciudad: 'Roma', terminos: ['langostino Roma', 'gamberi Roma', 'merluza Roma', 'calamar Roma'] },
  { ciudad: 'París', terminos: ['langostino París', 'crevette París', 'merluza París', 'calamar París'] },
  { ciudad: 'Londres', terminos: ['shrimp London', 'langostino London', 'merluza London', 'calamar London'] },
  { ciudad: 'Buenos Aires', terminos: ['langostino Buenos Aires', 'merluza Buenos Aires', 'calamar Buenos Aires'] },
  { ciudad: 'Moscú', terminos: ['langostino Moscú', 'shrimp Moscow', 'merluza Moscú', 'calamar Moscú'] },
];

function obtenerToken() {
  return process.env.INSTAGRAM_ACCESS_TOKEN;
}

function obtenerUserId() {
  return process.env.INSTAGRAM_USER_ID;
}

/**
 * Paso 1: Busca un hashtag en Instagram por término.
 * Endpoint: GET https://graph.facebook.com/v21.0/ig_hashtag_search?user_id={user_id}&q={q}
 */
export async function buscarHashtag(termino, userId, token) {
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
    throw new Error(`[REELS] Error ${resp.status} buscando hashtag "${termino}": ${JSON.stringify(json)}`);
  }

  return json.data || [];
}

/**
 * Paso 2: Obtiene los top media de un hashtag.
 * Endpoint: GET https://graph.facebook.com/v21.0/{hashtag_id}/top_media?user_id={user_id}&fields={fields}
 */
export async function obtenerTopMedia(hashtagId, userId, token) {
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
    throw new Error(`[REELS] Error ${resp.status} obteniendo top_media del hashtag ${hashtagId}: ${JSON.stringify(json)}`);
  }

  return json.data || [];
}

/**
 * Filtra solo reels con vistas > 500k y ordena por likes descendente.
 */
export function filtrarReelsViral(media) {
  const reels = media.filter((m) => {
    const esReel = m.media_type === 'REEL' || m.media_type === 'VIDEO';
    const tieneVistas = (m.views_count || 0) >= MIN_VIEWS;
    return esReel && tieneVistas;
  });

  return reels.sort((a, b) => (b.like_count || 0) - (a.like_count || 0));
}

/**
 * Extrae los 3 mejores reels: gancho, frase, música, estructura.
 */
export function extraerTop3(reels, ciudad, termino) {
  const top = reels.slice(0, TOP_N);
  return top.map((reel, index) => {
    const caption = reel.caption || '';
    const lineas = caption.split('\n').filter((l) => l.trim().length > 0);

    return {
      posicion: index + 1,
      ciudad,
      termino_busqueda: termino,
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
export function guardarResultados(resultados) {
  const fecha = new Date().toISOString().split('T')[0];
  const nombreArchivo = `reels-virales-ciudad-pescado-${fecha}.json`;
  const rutaArchivo = join(OUTPUT_DIR, nombreArchivo);

  if (!existsSync(OUTPUT_DIR)) {
    mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const payload = {
    fecha_generacion: new Date().toISOString(),
    tipo: 'ciudad-pescado',
    total_busquedas: resultados.length,
    resultados,
  };

  writeFileSync(rutaArchivo, JSON.stringify(payload, null, 2), 'utf-8');
  console.log(`[REELS VIRALES CIUDAD-PESCADO] Guardado en: ${rutaArchivo}`);
  return rutaArchivo;
}

/**
 * Procesa todas las búsquedas: 10 ciudades con sus términos ya definidos.
 * Para cada término: buscar hashtag -> obtener top_media -> filtrar -> extraer top 3.
 * El pescado ya está incluido en el término (ej: "langostino Tokio"), no se duplica.
 */
export async function procesarTodasLasBusquedas() {
  const token = obtenerToken();
  const userId = obtenerUserId();

  if (!token) {
    throw new Error('[REELS] Falta INSTAGRAM_ACCESS_TOKEN en variables de entorno / GitHub Secrets.');
  }
  if (!userId) {
    throw new Error('[REELS] Falta INSTAGRAM_USER_ID en variables de entorno / GitHub Secrets.');
  }

  const todosLosResultados = [];

  for (const { ciudad, terminos } of CIUDADES) {
    for (const termino of terminos) {
      try {
        // Paso 1: buscar hashtag (termino ya incluye ciudad y pescado)
        const hashtags = await buscarHashtag(termino, userId, token);

        if (!hashtags || hashtags.length === 0) {
          todosLosResultados.push({
            ciudad,
            termino_busqueda: termino,
            estado: 'SIN_HASHTAGS',
            mensaje: `No se encontraron hashtags para "${termino}"`,
            reels_encontrados: 0,
            top3: [],
          });
          continue;
        }

        // Usar el primer hashtag relevante
        const hashtag = hashtags[0];
        const hashtagId = hashtag.id;
        const hashtagNombre = hashtag.name || '';

        // Paso 2: obtener top_media
        const media = await obtenerTopMedia(hashtagId, userId, token);

        // Paso 3: filtrar y ordenar
        const reelsFiltrados = filtrarReelsViral(media);

        // Paso 4: extraer top 3
        const top3 = extraerTop3(reelsFiltrados, ciudad, termino);

        todosLosResultados.push({
          ciudad,
          termino_busqueda: termino,
          hashtag_usado: hashtagNombre,
          hashtag_id: hashtagId,
          estado: 'OK',
          mensaje: 'Búsqueda completada',
          reels_encontrados: reelsFiltrados.length,
          top3,
        });
      } catch (err) {
        todosLosResultados.push({
          ciudad,
          termino_busqueda: termino,
          estado: 'ERROR',
          mensaje: err.message,
          reels_encontrados: 0,
          top3: [],
        });
      }
    }
  }

  guardarResultados(todosLosResultados);
  return todosLosResultados;
}

export { buscarHashtag, obtenerTopMedia, filtrarReelsViral, extraerTop3, guardarResultados, procesarTodasLasBusquedas };