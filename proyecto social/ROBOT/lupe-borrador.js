#!/usr/bin/env node
/**
 * PROYECTO SOCIAL - LUPE / RECETAS - MODO BORRADOR (prueba, NO publica)
 *
 * Genera: guion (GPT) -> foto (DALL-E 3) -> voz (TTS) -> video 15s (FFmpeg)
 * y manda el video por WhatsApp al número de aprobación (+5492236885095).
 * NO publica en Instagram ni en Facebook.
 *
 * Uso: node "proyecto social/ROBOT/lupe-borrador.js" [id-receta]
 * Env: OPENAI_API_KEY, WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_NUMERO_DESTINO
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { generarGuionReceta, generarFotoReceta, descargarImagen, generarVozLupe } from './lib/openai.js';
import { armarVideoReceta } from './lib/ffmpeg.js';
import { enviarBorradorWhatsApp } from './lib/whatsapp.js';
import { buscarGanchosViral } from './lib/viral-instagram.js';

const ROOT = join(process.cwd(), 'proyecto social');
const OUT = join(ROOT, 'ROBOT', 'salida');
const RES = join(ROOT, 'ROBOT', 'resultado-lupe.json');
const LOGO = join(ROOT, 'INSUMOS', 'logo.png');

const RECETAS = [
  { id: 'gambas-al-ajillo', producto: 'gambas peladas', plato: 'gambas al ajillo', utensilio: 'sartén', vino: 'Torrontés de Salta' },
  { id: 'langostinos-al-ajillo', producto: 'langostinos', plato: 'langostinos al ajillo', utensilio: 'sartén', vino: 'Chardonnay de Mendoza' },
  { id: 'merluza-al-horno', producto: 'merluza', plato: 'merluza al horno', utensilio: 'fuente de horno', vino: 'Sauvignon Blanc de Mendoza' }
];

const res = { fecha: new Date().toISOString(), modo: 'borrador (NO publica)', ok: false, receta: null, pasos: {}, whatsapp: null, error: null };
const guardar = () => writeFileSync(RES, JSON.stringify(res, null, 2) + '\n', 'utf-8');

try {
  if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
  const idArg = (process.argv[2] || '').trim();
  const receta = RECETAS.find((r) => r.id === idArg) || RECETAS[0];
  res.receta = receta;
  const config = JSON.parse(readFileSync(join(ROOT, 'ROBOT', 'config-lupe.json'), 'utf-8'));

  let gancho = null;
  try {
    const virales = await buscarGanchosViral();
    gancho = virales && virales.length ? virales[0].gancho : null;
  } catch (e) {
    console.warn('[LUPE] gancho viral omitido:', e.message);
  }
  res.pasos.gancho = gancho;

  const guion = await generarGuionReceta({ producto: receta.producto, receta: receta.plato, vino: receta.vino, ganchoViral: gancho });
  res.pasos.guion = guion;
  console.log('[LUPE] Guion OK');

  const imgUrl = await generarFotoReceta({ producto: receta.producto, plato: receta.plato, utensilio: receta.utensilio });
  const imagenRuta = join(OUT, `${receta.id}-foto.png`);
  await descargarImagen(imgUrl, imagenRuta);
  res.pasos.foto = imagenRuta;
  console.log('[LUPE] Foto OK');

  const audioRuta = join(OUT, `${receta.id}-voz.mp3`);
  await generarVozLupe({ guion, destino: audioRuta });
  res.pasos.voz = audioRuta;
  console.log('[LUPE] Voz OK');

  const videoRuta = join(OUT, `${receta.id}-video.mp4`);
  await armarVideoReceta({ imagenRuta, audioRuta, logoRuta: LOGO, salidaRuta: videoRuta, duracionSegundos: 15 });
  res.pasos.video = videoRuta;
  res.pasos.video_bytes = statSync(videoRuta).size;
  console.log('[LUPE] Video OK:', videoRuta, res.pasos.video_bytes, 'bytes');

  const caption = `${receta.plato.toUpperCase()} - FROM PATAGONIA SEAFOOD\n\n${guion}\n\n${config.cierre_fijo || 'Probalas, son de From Patagonia Seafood.'}\n\n[BORRADOR - responde SI o NO]`;
  const wa = await enviarBorradorWhatsApp({ videoRuta, caption });
  res.whatsapp = wa;
  console.log('[LUPE] Borrador enviado por WhatsApp:', wa.messageId || '(sin id)');

  res.ok = true;
  guardar();
} catch (err) {
  res.error = String((err && err.message) || err);
  console.error('[LUPE] ERROR:', res.error);
  guardar();
  process.exitCode = 1;
}
