/**
 * PROYECTO SOCIAL - Robot Secretaria (Audio WhatsApp)
 * From Patagonia Seafood
 *
 * Permite a la secretaria enviar y recibir audios por WhatsApp.
 * Órdenes por audio mientras manejás, leer borradores, resumir mails, avisar novedades.
 *
 * Todo se lee de process.env (GitHub Secrets / variables de entorno).
 * Nunca se escriben claves ni valores de credenciales en el código.
 *
 * Llaves de entorno (nombres, sin valores):
 *   WHATSAPP_TOKEN
 *   WHATSAPP_PHONE_NUMBER_ID
 *   OPENAI_API_KEY (para TTS y transcripción Whisper)
 *
 * Endpoints reales (no inventados):
 *   - Subir media WhatsApp: POST https://graph.facebook.com/v21.0/{phone-number-id}/media
 *   - Enviar mensaje WhatsApp: POST https://graph.facebook.com/v21.0/{phone-number-id}/messages
 *   - Transcribir audio OpenAI Whisper: POST https://api.openai.com/v1/audio/transcriptions
 *   - TTS OpenAI: POST https://api.openai.com/v1/audio/speech
 */

import { readFileSync, createReadStream, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

const API_VERSION = 'v21.0';
const BASE_URL = `https://graph.facebook.com/${API_VERSION}`;

function faltaVariables() {
  const faltantes = [];
  if (!WHATSAPP_TOKEN) faltantes.push('WHATSAPP_TOKEN');
  if (!WHATSAPP_PHONE_NUMBER_ID) faltantes.push('WHATSAPP_PHONE_NUMBER_ID');
  return faltantes;
}

/**
 * Paso 1: Sube un archivo de audio a WhatsApp Cloud API y devuelve el media_id.
 * Endpoint real: POST https://graph.facebook.com/v21.0/{phone-number-id}/media
 */
async function subirAudioAMedia(audioRuta) {
  const faltantes = faltaVariables();
  if (faltantes.length > 0) {
    throw new Error(
      `[AUDIO] Faltan variables de entorno: ${faltantes.join(', ')}. ` +
      `Agregalas en GitHub Secrets y volvé a correr.`
    );
  }

  const form = new FormData();
  form.append('file', createReadStream(audioRuta));
  form.append('messaging_product', 'whatsapp');
  form.append('type', 'audio');

  const resp = await fetch(`${BASE_URL}/${WHATSAPP_PHONE_NUMBER_ID}/media`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`
    },
    body: form
  });

  const texto = await resp.text();
  let json;
  try { json = JSON.parse(texto); } catch { json = { raw: texto }; }

  if (!resp.ok) {
    throw new Error(
      `[AUDIO] Error ${resp.status} subiendo audio a WhatsApp: ${JSON.stringify(json)}`
    );
  }

  if (!json.id) {
    throw new Error(
      `[AUDIO] La respuesta no trae media_id. Respuesta: ${JSON.stringify(json)}`
    );
  }

  return json.id;
}

/**
 * Paso 2: Envía el audio subido como mensaje de WhatsApp.
 * Endpoint real: POST https://graph.facebook.com/v21.0/{phone-number-id}/messages
 *
 * NOTA: WhatsApp no acepta campo 'caption' en mensajes tipo audio.
 */
async function enviarAudioComoMensaje(mediaId, numeroDestino) {
  const url = `${BASE_URL}/${WHATSAPP_PHONE_NUMBER_ID}/messages`;

  const body = JSON.stringify({
    messaging_product: 'whatsapp',
    to: numeroDestino,
    type: 'audio',
    audio: {
      id: mediaId
    }
  });

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body
  });

  const texto = await resp.text();
  let json;
  try { json = JSON.parse(texto); } catch { json = { raw: texto }; }

  if (!resp.ok) {
    throw new Error(
      `[AUDIO] Error ${resp.status} enviando audio por WhatsApp: ${JSON.stringify(json)}`
    );
  }

  return json;
}

/**
 * Envía un archivo de audio por WhatsApp al número destino.
 * Sube el audio como media y luego lo envía como mensaje tipo audio.
 * No envía nada sin tu orden previa.
 */
export async function enviarAudioWhatsApp({ audioRuta, numeroDestino }) {
  if (!audioRuta) {
    throw new Error('[AUDIO] Falta ruta del archivo de audio (audioRuta).');
  }
  if (!numeroDestino) {
    throw new Error('[AUDIO] Falta número de destino (numeroDestino).');
  }

  const mediaId = await subirAudioAMedia(audioRuta);
  return await enviarAudioComoMensaje(mediaId, numeroDestino);
}

/**
 * Recibe un audio de WhatsApp y lo transcribe a texto usando OpenAI Whisper.
 * Endpoint real: POST https://api.openai.com/v1/audio/transcriptions
 * Modelo: whisper-1
 */
export async function transcribirAudioEntrante(audioRuta) {
  if (!audioRuta) {
    throw new Error('[AUDIO] Falta ruta del archivo de audio (audioRuta) para transcribir.');
  }
  if (!OPENAI_API_KEY) {
    throw new Error(
      '[AUDIO] Falta OPENAI_API_KEY en variables de entorno / GitHub Secrets. ' +
      'No se puede transcribir audio sin ella.'
    );
  }

  const form = new FormData();
  form.append('file', createReadStream(audioRuta));
  form.append('model', 'whisper-1');

  const resp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`
    },
    body: form
  });

  const texto = await resp.text();
  let json;
  try { json = JSON.parse(texto); } catch { json = { raw: texto }; }

  if (!resp.ok) {
    throw new Error(
      `[AUDIO] Error ${resp.status} de OpenAI Whisper: ${JSON.stringify(json)}`
    );
  }

  return json.text || '';
}

/**
 * Convierte texto a audio (TTS) para leer borradores, resumir mails, avisar novedades.
 * Usa OpenAI TTS si OPENAI_API_KEY está disponible.
 *
 * Endpoint real de OpenAI TTS: POST https://api.openai.com/v1/audio/speech
 */
export async function generarAudioTexto(texto, destino) {
  if (!texto) {
    throw new Error('[AUDIO] Falta texto para convertir a audio.');
  }
  if (!destino) {
    throw new Error('[AUDIO] Falta ruta de destino (destino) para el archivo de audio.');
  }

  if (!OPENAI_API_KEY) {
    throw new Error(
      '[AUDIO] Falta OPENAI_API_KEY en variables de entorno / GitHub Secrets. ' +
      'No se puede generar audio TTS sin ella.'
    );
  }

  const resp = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'tts-1',
      voice: 'alloy',
      input: texto
    })
  });

  if (!resp.ok) {
    const textoError = await resp.text();
    throw new Error(
      `[AUDIO] Error ${resp.status} de OpenAI TTS: ${textoError}`
    );
  }

  const buffer = Buffer.from(await resp.arrayBuffer());
  writeFileSync(destino, buffer);

  return destino;
}

export { enviarAudioWhatsApp, transcribirAudioEntrante, generarAudioTexto };