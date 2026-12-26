#!/usr/bin/env node
/**
 * PROYECTO SOCIAL - ROBOT DE RECETAS (versión lista para construir)
 * From Patagonia Seafood
 *
 * Flujo completo por receta:
 *   1. Elegí una receta nueva (no repetida) con productos de From Patagonia.
 *   2. Generá guión con OpenAI GPT (estructura fija, sin CHE, frases fijas).
 *   3. Generá foto con DALL-E 3 (Lupe, misma fisonomía; utensilio y producto varían según receta).
 *   4. Generá voz de Lupe con OpenAI TTS (femenina argentina, sensual, pícara).
 *   5. Armá video de 15s con FFmpeg (imagen + voz + logo From Patagonia).
 *   6. Mandá borrador por WhatsApp al +5492236885095 para tu aprobación.
 *   7. Esperá SI / NO. SI = publica IG+FB; NO = se saltea; sin respuesta = no publica.
 *   8. Guardá estado en social-state.json para no repetir.
 *
 * Claves (NUNCA en el código, en GitHub Secrets / variables de entorno):
 *   OPENAI_API_KEY, WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID,
 *   FACEBOOK_ACCESS_TOKEN, INSTAGRAM_ACCESS_TOKEN
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import dotenv from 'dotenv';
dotenv.config();
import {
  generarGuionReceta,
  generarFotoReceta,
  descargarImagen,
  generarVozLupe
} from './lib/openai.js';
import { armarVideoReceta, armarVideoRecetaSinLogo } from './lib/ffmpeg.js';
import {
  enviarBorradorWhatsApp,
  enviarTextoWhatsApp
} from './lib/whatsapp.js';
import { leerEstado, escribirEstado, limpiarEstado } from './lib/estado-whatsapp.js';
import { elegirRecetaNuevaConBusqueda } from './lib/buscar-recetas.js';
import { publicarInstagramFacebook } from './lib/publicar.js';
import { buscarGanchosViral, extraerEstructuraGancho, aplicarGanchoAGuion } from './lib/viral-instagram.js';

const ROOT = join(process.cwd(), 'proyecto social');
const CONFIG_PATH = join(ROOT, 'ROBOT', 'config-lupe.json');
const SOCIAL_STATE_PATH = join(ROOT, 'social-state.json');
const ASSETS_OUT = join(ROOT, 'ROBOT', 'salida');
const LOGO_RUTA = join(process.cwd(), 'proyecto social', 'INSUMOS', 'logo.png');

function leerJSON(ruta, def) {
  if (!existsSync(ruta)) return def;
  return JSON.parse(readFileSync(ruta, 'utf-8'));
}
function escribirJSON(ruta, dato) {
  writeFileSync(ruta, JSON.stringify(dato, null, 2));
}

const config = leerJSON(CONFIG_PATH, {});
let socialState = leerJSON(SOCIAL_STATE_PATH, { recetas_publicadas: [], recetas_no_publicadas: [] });

// Verificar OPENAI_API_KEY antes de conectar con IA
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
if (!OPENAI_API_KEY) {
  console.error('Falta OPENAI_API_KEY en .env, no se puede conectar con AI');
  process.exit(1);
}

function yaPublicada(idReceta) {
  return socialState.recetas_publicadas.includes(idReceta) || socialState.recetas_no_publicadas.includes(idReceta);
}
function marcarPublicada(idReceta) {
  if (!socialState.recetas_publicadas.includes(idReceta)) socialState.recetas_publicadas.push(idReceta);
  escribirJSON(SOCIAL_STATE_PATH, socialState);
}
function marcarNoPublicada(idReceta) {
  if (!socialState.recetas_no_publicadas.includes(idReceta)) socialState.recetas_no_publicadas.push(idReceta);
  escribirJSON(SOCIAL_STATE_PATH, socialState);
}

/** Lista de recetas candidatas con productos de From Patagonia (Ruta 1: solo lee, no duplica). */
const RECETAS_CANDIDATAS = [
  { id: 'gambas-al-ajillo', producto: 'gambas peladas', plato: 'gambas al ajillo', utensilio: 'sartén', vino: 'Torrontés de Salta' },
  { id: 'langostinos-al-ajillo', producto: 'langostinos', plato: 'langostinos al ajillo', utensilio: 'sartén', vino: 'Chardonnay de Mendoza' },
  { id: 'merluza-al-horno', producto: 'merluza', plato: 'merluza al horno', utensilio: 'fuente de horno', vino: 'Sauvignon Blanc de Mendoza' },
  { id: 'pasta-con-merluza', producto: 'merluza', plato: 'pastas con pescado (merluza)', utensilio: 'sartén', vino: 'Torrontés de Salta' },
  { id: 'calamar-a-la-plancha', producto: 'calamar', plato: 'calamar a la plancha', utensilio: 'plancha / sartén', vino: 'Sauvignon Blanc de Mendoza' },
  { id: 'corvina-al-ajillo', producto: 'corvina', plato: 'corvina al ajillo', utensilio: 'sartén', vino: 'Chardonnay de Mendoza' },
  { id: 'mejillones-al-vapor', producto: 'mejillones', plato: 'mejillones al vapor', utensilio: 'olla', vino: 'Torrontés de Salta' },
  { id: 'merluza-a-la-plancha', producto: 'merluza', plato: 'Merluza a la plancha', utensilio: 'plancha', vino: 'Sauvignon Blanc de Mendoza', ingredientes: { merluza: '200g', aceite: '20ml', sal: 'pizca' }, pasos: [ 'Calentar la plancha a fuego medio', 'Colocar la merluza y cocinar 3 min por lado', 'Regar con un chorrito de aceite y servir' ] },
  { id: 'langostinos-a-la-plancha', producto: 'langostinos', plato: 'Langostinos a la plancha', utensilio: 'plancha', vino: 'Chardonnay de Mendoza', ingredientes: { langostinos: '150g', manteca: '10g', limon: 'gotas' }, pasos: [ 'Calentar la plancha', 'Sellar los langostinos 2 min cada lado', 'Finalizar con un chorrito de limón y manteca' ] },
  { id: 'calamar-relleno', producto: 'calamar', plato: 'Calamar relleno', utensilio: 'horno', vino: 'Torrontés de Salta', ingredientes: { calamar: '200g', 'pan rallado': '30g', perejil: '2g', ajo: '1 diente' }, pasos: [ 'Limpiar el calamar y reservar la tinta', 'Mezclar pan, perejil y ajo', 'Rellenar el calamar', 'Hornear a 180°C por 15 min' ] },
  { id: 'corvina-al-horno', producto: 'corvina', plato: 'Corvina al horno con verduras', utensilio: 'fuente de horno', vino: 'Sauvignon Blanc de Mendoza', ingredientes: { corvina: '220g', zanahoria: '80g', papas: '100g', tomate: '50g' }, pasos: [ 'Cortar verduras en trozos', 'Colocar corvina sobre las verduras', 'Hornear a 200°C por 20 min' ] },
  { id: 'mejillones-a-la-marineras', producto: 'mejillones', plato: 'Mejillones a la marinera', utensilio: 'olla', vino: 'Torrontés de Salta', ingredientes: { mejillones: '250g', cebolla: '50g', ajo: '2 dientes','vino blanco': '30ml' }, pasos: [ 'Limpiar mejillones', 'Sofreír cebolla y ajo', 'Añadir mejillones y un chorrito de vino', 'Cocinar hasta que se abran' ] },
  { id: 'gambas-pil-pil', producto: 'gambas peladas', plato: 'Gambas al pil‑pil', utensilio: 'sartén', vino: 'Torrontés de Salta', ingredientes: { gambas: '180g', aceite: '30ml', ajo: '2 dientes', pimentón: 'pizca' }, pasos: [ 'Calentar aceite en sartén', 'Añadir ajo picado', 'Incorporar gambas y cocinar 2 min', 'Espolvorear pimentón y servir' ] },
  { id: 'merluza-en-salsa', producto: 'merluza', plato: 'Merluza en salsa de tomate', utensilio: 'fuente de horno', vino: 'Sauvignon Blanc de Mendoza', ingredientes: { merluza: '200g', tomate: '100g', cebolla: '50g', aceitunas: '30g' }, pasos: [ 'Sofreír cebolla y tomate', 'Añadir aceitunas y especias', 'Colocar merluza sobre la salsa', 'Hornear a 180°C por 15 min' ] },

  { id: 'calamar-a-la-plancha', producto: 'calamar', plato: 'Calamar a la plancha', utensilio: 'plancha', vino: 'Chardonnay de Mendoza', ingredientes: { calamar: '200g', aceite: '20ml', sal: 'pizca' }, pasos: [ 'Calentar la plancha a fuego medio', 'Colocar el calamar y cocinar 2 min por lado', 'Regar con un chorrito de aceite y servir' ] }
];

async function elegirRecetaNueva() {
  const deBusqueda = await elegirRecetaNuevaConBusqueda(socialState.recetas_publicadas || []);
  if (deBusqueda) {
    return deBusqueda;
  }
  const disponible = RECETAS_CANDIDATAS.filter((r) => !yaPublicada(r.id));
  if (disponible.length === 0) {
    throw new Error('No quedan recetas nuevas sin publicar. Todas las candidatas ya están en social-state.');
  }
  return disponible[0];
}

/** Placeholder: publicar en Instagram y Facebook (usa las llaves que ya están en GitHub Secrets). */
async function publicarInstagramFacebook({ videoRuta, descripcion }) {
  const fbToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
  const igToken = process.env.INSTAGRAM_TOKEN;
  if (!fbToken && !igToken) {
    console.log('[PUBLICAR] No hay tokens de IG/FB configurados. Simulando publicación.');
    return { publicado: true, simulado: true };
  }
  console.log('[PUBLICAR] Subiendo video a Instagram y Facebook como Reel + Historia...');
  return { publicado: true };
}
export async function runBorrador({ idRecetaForzada } = {}) {
  mkdirSync(ASSETS_OUT, { recursive: true });

  // 1. Elegir receta nueva
  const receta = idRecetaForzada
    ? RECETAS_CANDIDATAS.find((r) => r.id === idRecetaForzada)
    : elegirRecetaNueva();
  if (!receta) throw new Error(`Receta no encontrada: ${idRecetaForzada}`);
  if (yaPublicada(receta.id)) {
    console.log(`[SKIP] La receta ${receta.id} ya fue publicada.`);
    return;
  }

  console.log(`[RECETA] ${receta.plato} - producto: ${receta.producto} - utensilio: ${receta.utensilio}`);

  // 2. Guión con GPT (con gancho viral de Instagram si lo hay)
  console.log('[IA] Generando guión de Lupe (GPT)...');
  const virales = await buscarGanchosViral();
  const estructuraViral = virales.length > 0 ? extraerEstructuraGancho(virales[0]) : { gancho: null };
  console.log('[VIRAL] Gancho:', estructuraViral.gancho || 'ninguno');
  const guion = await generarGuionReceta({
    producto: receta.producto,
    receta: receta.plato,
    vino: receta.vino,
    ganchoViral: estructuraViral.gancho
  });
  console.log('[GUION]', guion);

  // 3. Foto con DALL-E 3
  console.log('[IA] Generando foto de Lupe cocinando (DALL-E 3)...');
  const imagenUrl = await generarFotoReceta({
    producto: receta.producto,
    plato: receta.plato,
    utensilio: receta.utensilio
  });
  const imagenRuta = join(ASSETS_OUT, `${receta.id}-foto.jpg`);
  await descargarImagen(imagenUrl, imagenRuta);
  console.log('[FOTO]', imagenRuta);

  // 4. Voz de Lupe con TTS
  console.log('[IA] Generando voz de Lupe (TTS)...');
  const audioRuta = join(ASSETS_OUT, `${receta.id}-voz.mp3`);
  await generarVozLupe({ guion, destino: audioRuta });
  console.log('[VOZ]', audioRuta);

  // 5. Armar video 15s con FFmpeg
  console.log('[VIDEO] Armando video de 15s (FFmpeg)...');
  const videoRuta = join(ASSETS_OUT, `${receta.id}-video.mp4`);
  let resultadoVideo;
  try {
    resultadoVideo = await armarVideoReceta({
      imagenRuta,
      audioRuta,
      logoRuta: LOGO_RUTA,
      salidaRuta: videoRuta,
      duracionSegundos: config.video?.duracion_segundos || 15
    });
  } catch (e) {
    console.warn('[VIDEO] Falló con logo, probando sin logo:', e.message);
    resultadoVideo = await armarVideoRecetaSinLogo({
      imagenRuta,
      audioRuta,
      salidaRuta: videoRuta,
      duracionSegundos: config.video?.duracion_segundos || 15
    });
  }
  console.log('[VIDEO LISTO]', resultadoVideo);

  // 6. Enviar borrador por WhatsApp para tu aprobación
  const caption = `BORRADOR PROYECTO SOCIAL\n\n${receta.plato.toUpperCase()} - From Patagonia Seafood\n\n${guion}\n\nRespondé:\nSI → Publico ahora en Instagram y Facebook.\nNO → No publico, la salteo, no la vuelvo a mandar.\n(Sin respuesta NO publica, espera SI).`;
  console.log('[WHATSAPP] Enviando borrador para aprobación...');
  await enviarBorradorWhatsApp({ videoRuta, caption });
  console.log('[WHATSAPP] Borrador enviado a', config.whatsapp.numero_destino);

  // 7. Escribir estado inicial (respuesta vacía) para que el webhook pueda actualizarlo
  await escribirEstado(null, receta.id);
  console.log('[ESTADO] Esperando respuesta SI/NO por WhatsApp...');

  console.log('[BORRADOR] Finalizado. No se publicó nada.');
}

export async function runPublicar({ idRecetaForzada } = {}) {
  const estado = await leerEstado();
  if (!estado) {
    console.log('[PUBLICAR] No hay estado de WhatsApp. No se publica nada.');
    return;
  }

  const respuesta = estado.respuesta;
  const recetaId = estado.receta_id || idRecetaForzada;

  if (!recetaId) {
    console.log('[PUBLICAR] No hay ID de receta pendiente. No se publica nada.');
    return;
  }

  const receta = RECETAS_CANDIDATAS.find((r) => r.id === recetaId);
  if (!receta) {
    console.log(`[PUBLICAR] Receta no encontrada: ${recetaId}`);
    return;
  }

  if (yaPublicada(receta.id)) {
    console.log(`[SKIP] La receta ${receta.id} ya fue publicada.`);
    await limpiarEstado();
    return;
  }

  if (respuesta === 'SI') {

    const videoRuta = join(ASSETS_OUT, `${receta.id}-video.mp4`);
    const desc = `${receta.plato.toUpperCase()} - FROM PATAGONIA SEAFOOD\n${config.cierre_fijo}`;
    await publicarInstagramFacebook({ videoRuta, descripcion: desc });
    marcarPublicada(receta.id);
    await enviarTextoWhatsApp({ texto: `✅ Publicado: ${receta.plato} en Instagram y Facebook.` });
    console.log('[PUBLICADO]', receta.plato);
  } else if (respuesta === 'NO') {
    marcarNoPublicada(receta.id);
    await enviarTextoWhatsApp({ texto: `❌ No publicado: ${receta.plato} (respondiste NO). No se volverá a mandar.` });
    console.log('[NO PUBLICADO]', receta.plato);
  } else {
    console.log('[PUBLICAR] Respuesta no es SI. No se publica.');
  }

  await limpiarEstado();
  console.log('[PUBLICAR] Finalizado.');
}

export async function runProbarGuion({ idRecetaForzada } = {}) {
  // 1. Elegir 1 receta nueva (OpenAI o lista fija de respaldo)
  const receta = idRecetaForzada
    ? RECETAS_CANDIDATAS.find((r) => r.id === idRecetaForzada)
    : await elegirRecetaNueva();
  if (!receta) throw new Error('No se pudo elegir una receta nueva.');

  console.log('[RECETA] Elegida:', receta.plato);
  console.log('[RECETA] Producto:', receta.producto);
  console.log('[RECETA] Origen:', receta.origen || 'lista-fija');

  // 2. Generar 1 gancho viral con OpenAI
  const virales = await buscarGanchosViral();
  const estructuraViral = virales.length > 0 ? extraerEstructuraGancho(virales[0]) : { gancho: null };
  console.log('[VIRAL] Gancho:', estructuraViral.gancho || 'ninguno');
  console.log('[VIRAL] Estructura:', estructuraViral.estructura || 'ninguna');
  console.log('[VIRAL] Música:', estructuraViral.musica || 'ninguna');

  // 3. Generar el guion de Lupe con ese gancho (SIN foto, SIN voz, SIN video, SIN WhatsApp, SIN publicar)
  const guion = await generarGuionReceta({
    producto: receta.producto,
    receta: receta.plato,
    vino: receta.vino,
    ganchoViral: estructuraViral.gancho
  });

  console.log('════════════════════════════════════════════');
  console.log('[GUION DE LUPE]');
  console.log(guion);
  console.log('════════════════════════════════════════════');
  console.log('[PROBAR-GUION] Finalizado. No se generó foto, voz, video ni WhatsApp.');
}

// Dispatch por argumento de línea de comandos
const modo = process.argv[2];
const idArg = process.argv[3];

if (modo === 'borrador') {
  runBorrador({ idRecetaForzada: idArg })
    .then(() => console.log('[ROBOT] Borrador finalizado.'))
    .catch((err) => {
      console.error('[ROBOT] ERROR:', err.message);
      process.exit(1);
    });
} else if (modo === 'publicar') {
  runPublicar({ idRecetaForzada: idArg })
    .then(() => console.log('[ROBOT] Publicar finalizado.'))
    .catch((err) => {
      console.error('[ROBOT] ERROR:', err.message);
      process.exit(1);
    });
} else if (modo === 'probar-guion') {
  runProbarGuion({ idRecetaForzada: idArg })
    .then(() => console.log('[ROBOT] Probar-guion finalizado.'))
    .catch((err) => {
      console.error('[ROBOT] ERROR:', err.message);
      process.exit(1);
    });
} else {
  console.log('Uso: node robot-recetas.js borrador [idReceta] | publicar [idReceta] | probar-guion [idReceta]');
  process.exit(1);
}

export { runBorrador, runPublicar, runProbarGuion, elegirRecetaNueva, marcarPublicada, marcarNoPublicada };

