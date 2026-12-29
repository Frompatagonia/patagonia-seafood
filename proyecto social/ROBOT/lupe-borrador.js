#!/usr/bin/env node
/**
 * PROYECTO SOCIAL - LUPE / RECETAS - MODO BORRADOR (prueba, NO publica)
 *
 * Genera: guion (Groq) -> foto (Pollinations) -> voz (Edge TTS) -> video 15s (FFmpeg)
 * y manda el video por WhatsApp al número de aprobación (+5492236885095).
 * NO publica en Instagram ni en Facebook.
 *
 * Si falta GROQ_API_KEY: usa un guion de respaldo local y lo informa en resultado-lupe.json
 * ("falta": "GROQ_API_KEY").
 *
 * [2026-12-28] Ventana 24h: si estado-whatsapp.json NO tiene un mensaje del 5095 de las
 * últimas 24 horas, enviarBorradorWhatsApp() NO manda WhatsApp: deja el borrador PENDIENTE
 * y avisa por Telegram/mail. Si la corrida anterior dejó un pendiente y ahora la ventana
 * está abierta, esta corrida lo envía (se informa trasPendiente).
 *
 * [2026-12-29] Revisión ventana 24h:
 *  - El pendiente de la corrida anterior se detecta en resultado-lupe.json (whatsapp.pendiente)
 *    y TAMBIÉN en estado-whatsapp.json (campo pendiente) si el archivo está en el repo.
 *  - Se informa en resultado-lupe.json: pendiente_previo, pendiente_previo_dato y
 *    whatsapp.trasPendiente / whatsapp.pendiente (lo que devuelve enviarBorradorWhatsApp).
 *  - No se pisan datos del estado: los helpers de lib/whatsapp.js fusionan sobre lo existente.
 *
 * Uso: node "proyecto social/ROBOT/lupe-borrador.js" [id-receta]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { generarGuionReceta, generarFotoReceta, descargarImagen, generarVozLupe } from './lib/openai.js';
import { armarVideoReceta } from './lib/ffmpeg.js';
import { enviarBorradorWhatsApp, leerEstadoWhatsApp } from './lib/whatsapp.js';
import { buscarGanchosViral } from './lib/viral-instagram.js';

const ROOT = join(process.cwd(), 'proyecto social');
const OUT = join(ROOT, 'ROBOT', 'salida');
const RES = join(ROOT, 'ROBOT', 'resultado-lupe.json');
const LOGO = join(ROOT, 'INSUMOS', 'logo.png');

// ¿La corrida anterior dejó un borrador PENDIENTE por ventana WhatsApp cerrada?
let pendientePrevio = false;
let pendientePrevioDato = null;
try {
  if (existsSync(RES)) {
    const prev = JSON.parse(readFileSync(RES, 'utf-8'));
    if (prev && prev.whatsapp && prev.whatsapp.pendiente === true) {
      pendientePrevio = true;
      pendientePrevioDato = prev.whatsapp.pendiente_dato || { motivo: prev.whatsapp.motivo || 'ventana cerrada' };
    }
  }
} catch { pendientePrevio = false; }

try {
  const estadoWa = leerEstadoWhatsApp();
  if (estadoWa && estadoWa.pendiente) {
    pendientePrevio = true;
    pendientePrevioDato = pendientePrevioDato || estadoWa.pendiente;
  }
} catch (e) {
  console.warn('[LUPE] No se pudo leer estado-whatsapp.json:', String((e && e.message) || e));
}

const RECETAS = [
  { id: 'gambas-al-ajillo', producto: 'gambas peladas', plato: 'gambas al ajillo', utensilio: 'sartén', vino: 'Torrontés de Salta' },
  { id: 'langostinos-al-ajillo', producto: 'langostinos', plato: 'langostinos al ajillo', utensilio: 'sartén', vino: 'Chardonnay de Mendoza' },
  { id: 'merluza-al-horno', producto: 'merluza', plato: 'merluza al horno', utensilio: 'fuente de horno', vino: 'Sauvignon Blanc de Mendoza' }
];

const hayGroq = !!(process.env.GROQ_API_KEY && String(process.env.GROQ_API_KEY).trim());

const res = {
  fecha: new Date().toISOString(),
  modo: 'borrador (NO publica)',
  motor: { guion: hayGroq ? 'Groq' : 'respaldo local (falta GROQ_API_KEY)', foto: 'Pollinations', voz: 'Edge TTS' },
  falta: hayGroq ? null : 'GROQ_API_KEY',
  ok: false,
  receta: null,
  pasos: {},
  whatsapp: null,
  pendiente_previo: pendientePrevio,
  pendiente_previo_dato: pendientePrevioDato,
  error: null
};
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
  console.log('[LUPE] Guion OK. Fuente:', res.motor.guion);

  const imgUrl = await generarFotoReceta({ producto: receta.producto, plato: receta.plato, utensilio: receta.utensilio });
  const imagenRuta = join(OUT, `${receta.id}-foto.png`);
  await descargarImagen(imgUrl, imagenRuta);
  res.pasos.foto = imagenRuta;
  res.pasos.foto_bytes = statSync(imagenRuta).size;
  console.log('[LUPE] Foto OK (Pollinations):', res.pasos.foto_bytes, 'bytes');

  const audioRuta = join(OUT, `${receta.id}-voz.mp3`);
  await generarVozLupe({ guion, destino: audioRuta });
  res.pasos.voz = audioRuta;
  res.pasos.voz_bytes = statSync(audioRuta).size;
  console.log('[LUPE] Voz OK (Edge TTS):', res.pasos.voz_bytes, 'bytes');

  const videoRuta = join(OUT, `${receta.id}-video.mp4`);
  await armarVideoReceta({ imagenRuta, audioRuta, logoRuta: LOGO, salidaRuta: videoRuta, duracionSegundos: 15 });
  res.pasos.video = videoRuta;
  res.pasos.video_bytes = statSync(videoRuta).size;
  console.log('[LUPE] Video OK:', videoRuta, res.pasos.video_bytes, 'bytes');

  const caption = `${receta.plato.toUpperCase()} - FROM PATAGONIA SEAFOOD\n\n${guion}\n\n${config.cierre_fijo || 'Probalas, son de From Patagonia Seafood.'}\n\n[BORRADOR - responde SI o NO]`;
  if (pendientePrevio) {
    console.log('[LUPE] Habia un borrador PENDIENTE de la corrida anterior:', JSON.stringify(pendientePrevioDato));
  }
  const wa = await enviarBorradorWhatsApp({ videoRuta, caption, pendientePrevio });
  res.whatsapp = wa;
  if (wa && wa.enviado) {
    console.log('[LUPE] Borrador enviado por WhatsApp:', wa.messageId || '(sin id)', wa.trasPendiente ? '(era el pendiente de la corrida anterior)' : '');
  } else if (wa && wa.pendiente) {
    console.log('[LUPE] Ventana WhatsApp 24h CERRADA (' + wa.motivo + '). Borrador PENDIENTE en cola: NO se envio WhatsApp.');
  } else {
    console.log('[LUPE] WhatsApp sin envio:', JSON.stringify(wa));
  }

  res.ok = true;
  guardar();
} catch (err) {
  res.error = String((err && err.message) || err);
  console.error('[LUPE] ERROR:', res.error);
  guardar();
  process.exitCode = 1;
}
