/**
 * PROYECTO SOCIAL - Robot Secretaria Práctica (Orquestador)
 * From Patagonia Seafood
 *
 * Flujo completo de la secretaria:
 *   1. Lee mails entrantes de Zoho (via ./lib/zoho.js + ./lib/mail.js)
 *   2. Prepara borrador de respuesta para cada mail nuevo
 *   3. Guarda borrador en archivo local
 *   4. Genera audio resumen del borrador (TTS)
 *   5. Envia pregunta SI/NO por WhatsApp con audio resumen
 *   6. Espera respuesta del usuario (timeout 1 hora)
 *   7. Si SI -> registra que se enviaria (pendiente: implementar enviarMail() en ./lib/mail.js)
 *   8. Si NO -> no envia, se saltea, no la vuelve a mandar
 *   9. Sin respuesta -> no envia nada, espera. Nunca actua solo.
 *
 * Regla de oro: nunca publica ni envia automatico. Sin tu OK = no envia.
 *
 * Llaves de entorno (nombres, sin valores):
 *   ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN (via ./lib/zoho.js)
 *   WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_NUMERO_DESTINO
 *   OPENAI_API_KEY (para TTS de audio resumen)
 */

import { obtenerAccessTokenZoho } from './lib/zoho.js';
import {
  leerMailsEntrantes,
  prepararBorrador,
  guardarBorrador,
  enviarMail
} from './lib/mail.js';
import {
  enviarAudioWhatsApp,
  generarAudioTexto
} from './lib/audio.js';
import {
  enviarTextoWhatsApp,
  esperarRespuestaAprobacion
} from './lib/whatsapp.js';
import {
  escribirEstado,
  limpiarEstado
} from './lib/estado-whatsapp.js';
import { join } from 'node:path';
import { existsSync, mkdirSync } from 'node:fs';

const NUMERO_DESTINO = process.env.WHATSAPP_NUMERO_DESTINO || '+5492236885095';
const AUDIO_DIR = join(process.cwd(), 'proyecto social', 'ROBOT', 'audios');
const BORRADOR_DIR = join(process.cwd(), 'proyecto social', 'ROBOT', 'borradores');
const TIMEOUT_HORAS = 1;

function asegurarDirectorios() {
  for (const dir of [AUDIO_DIR, BORRADOR_DIR]) {
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
  }
}

/**
 * Procesa mails entrantes con flujo de aprobacion por WhatsApp.
 * Lee mails -> prepara borrador -> guarda -> genera audio -> pregunta SI/NO -> espera -> actua.
 */
export async function procesarMailsConAprobacion() {
  asegurarDirectorios();

  // Paso 1: Obtener access_token de Zoho
  let accessToken;
  try {
    accessToken = await obtenerAccessTokenZoho();
    console.log('[SECRETARIA] Access_token de Zoho obtenido.');
  } catch (err) {
    console.error(`[SECRETARIA] Error obteniendo access_token de Zoho: ${err.message}`);
    console.error('[SECRETARIA] Verifica que ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET y ZOHO_REFRESH_TOKEN esten en GitHub Secrets.');
    return { procesados: 0, enviados: 0, error: 'Falta access_token de Zoho' };
  }

  // Paso 2: Leer mails entrantes
  let mails;
  try {
    mails = await leerMailsEntrantes();
  } catch (err) {
    console.error(`[SECRETARIA] Error leyendo mails: ${err.message}`);
    return { procesados: 0, enviados: 0, error: err.message };
  }

  if (!mails || mails.length === 0) {
    console.log('[SECRETARIA] No hay mails nuevos.');
    return { procesados: 0, enviados: 0 };
  }

  console.log(`[SECRETARIA] Se encontraron ${mails.length} mail(s) nuevo(s).`);

  let enviados = 0;

  for (const mail of mails) {
    console.log(`\n[SECRETARIA] Procesando mail: ${mail.asunto || 'Sin asunto'} de ${mail.from || 'desconocido'}`);

    // Paso 3: Preparar borrador
    const borrador = prepararBorrador(mail);

    // Paso 4: Guardar borrador en archivo local
    let archivoBorrador;
    try {
      archivoBorrador = await guardarBorrador(borrador);
      console.log(`[SECRETARIA] Borrador guardado en: ${archivoBorrador}`);
    } catch (err) {
      console.error(`[SECRETARIA] Error guardando borrador: ${err.message}`);
      continue;
    }

    // Paso 5: Generar audio resumen del borrador
    let archivoAudio;
    try {
      archivoAudio = await generarAudioTexto(borrador.resumen || borrador.texto || 'Tenes un mail nuevo para revisar.');
      console.log(`[SECRETARIA] Audio generado en: ${archivoAudio}`);
    } catch (err) {
      console.error(`[SECRETARIA] Error generando audio: ${err.message}`);
      continue;
    }

    // Paso 6: Enviar pregunta SI/NO por WhatsApp con audio
    try {
      await enviarAudioWhatsApp(NUMERO_DESTINO, archivoAudio);
      await enviarTextoWhatsApp(NUMERO_DESTINO, `Mail de ${mail.from || 'desconocido'} - Asunto: ${mail.asunto || 'Sin asunto'}\n¿Lo envio? Responde SI o NO.`);
      await escribirEstado({ mail: mail.asunto || '', archivoBorrador });
    } catch (err) {
      console.error(`[SECRETARIA] Error enviando WhatsApp: ${err.message}`);
      continue;
    }

    // Paso 7: Esperar respuesta SI/NO
    let respuesta = null;
    try {
      respuesta = await esperarRespuestaAprobacion(TIMEOUT_HORAS);
    } catch (err) {
      console.error(`[SECRETARIA] Error esperando respuesta: ${err.message}`);
    }

    // Paso 8 y 9: Actuar segun respuesta
    if (respuesta === 'SI') {
      await enviarMail(borrador);
      enviados += 1;
    } else if (respuesta === 'NO') {
      console.log('[SECRETARIA] Respuesta NO. No se envia, se saltea.');
    } else {
      console.log('[SECRETARIA] Sin respuesta. No se envia nada.');
    }

    try {
      await limpiarEstado();
    } catch (err) {
      console.error(`[SECRETARIA] Error limpiando estado: ${err.message}`);
    }
  }

  return { procesados: mails.length, enviados: enviados };
}
