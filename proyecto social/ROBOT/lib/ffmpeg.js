/**
 * Ensamblador de video con FFmpeg para el PROYECTO SOCIAL.
 *
 * Arma un video de 15 segundos, vertical (9:16), para Instagram Reel + Historia:
 *   - Imagen generada por DALL-E 3 (Lupe cocinando)
 *   - Audio generado por OpenAI TTS (voz de Lupe)
 *   - Logo From Patagonia
 *   - Música bajita detrás (opcional)
 *
 * Versión GRATIS: SIN sincronización labial. La imagen es estática (o con leve movimiento) + voz.
 * Para sincro labial real se puede cambiar después a D-ID (~USD 6/mes).
 *
 * Requiere FFmpeg instalado en el entorno donde corre el robot.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';

/**
 * Arma el video final 15s vertical.
 * @param {string} imagenRuta - ruta a la imagen DALL-E (vertical)
 * @param {string} audioRuta - ruta al MP3 de voz de Lupe
 * @param {string} logoRuta - ruta al logo From Patagonia (PNG transparente)
 * @param {string} salidaRuta - ruta de salida MP4
 * @param {number} duracionSegundos - 15 por defecto
 * @returns {Promise<string>} ruta del video generado
 */
export async function armarVideoReceta({
  imagenRuta,
  audioRuta,
  logoRuta,
  salidaRuta,
  duracionSegundos = 15
}) {
  // Obtener duración real del audio para ajustar el video
  let duracionAudio = duracionSegundos;
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      audioRuta
    ]);
    duracionAudio = parseFloat(stdout.trim()) || duracionSegundos;
  } catch (e) {
    // si falla ffprobe, usamos la duración por defecto
  }

  // Filtro de video:
  // 1. Imagen como fondo, escalada y recortada a 1080x1920 (vertical 9:16) con leve zoom (ken burns)
  // 2. Logo de From Patagonia como marca de agua abajo-derecha, 80px, suave
  const filtroVideo = `
[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,
 zoompan=z='min(1+0.0025*on,1.15)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${Math.max(Math.ceil(duracionAudio * 25), 375)}:fps=25:s=1080x1920,
 format=yuv420p[base];
 [1:v]scale=80:-1,format=yuv420p,colorchannelmixer=aa=0.35[logo];
 [base][logo]overlay=main_w-overlay_w-20:main_h-overlay_h-20[conlogo]
`.trim();

  const args = [
    '-y', // sobrescribir si existe
    '-loop', '1',
    '-i', imagenRuta,          // input 0: imagen
    '-i', logoRuta,            // input 1: logo
    '-i', audioRuta,           // input 2: voz de Lupe
    '-filter_complex', filtroVideo,
    '-map', '[conlogo]',
    '-map', '2:a',             // audio del input 2
    '-c:v', 'libx264',
    '-preset', 'fast',
    '-crf', '20',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-shortest',               // termina cuando acaba el audio más corto
    '-t', String(Math.max(duracionAudio, 15)),
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    salidaRuta
  ];

  await execFileAsync(FFMPEG, args);
  return salidaRuta;
}

/**
 * Versión mínima sin logo (fallback si no hay logo disponible).
 */
export async function armarVideoRecetaSinLogo({ imagenRuta, audioRuta, salidaRuta, duracionSegundos = 15 }) {
  let duracionAudio = duracionSegundos;
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      audioRuta
    ]);
    duracionAudio = parseFloat(stdout.trim()) || duracionSegundos;
  } catch (e) { /* usar default */ }

  const filtroVideo = `
[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,
 zoompan=z='min(1+0.0025*on,1.15)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${Math.max(Math.ceil(duracionAudio * 25), 375)}:fps=25:s=1080x1920,
 format=yuv420p[video]
`.trim();

  await execFileAsync(FFMPEG, [
    '-y',
    '-loop', '1', '-i', imagenRuta,
    '-i', audioRuta,
    '-filter_complex', filtroVideo,
    '-map', '[video]', '-map', '1:a',
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '20',
    '-c:a', 'aac', '-b:a', '128k',
    '-shortest', '-t', String(duracionAudio),
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    salidaRuta
  ]);
  return salidaRuta;
}
