#!/usr/bin/env node
/**
 * SECTOR 3 - PRUEBA de la Secretaria (SOLO LECTURA)
 * Lee los mails entrantes de Zoho y manda un resumen por WhatsApp al número de aprobación.
 * NO responde ningún mail. NO envía nada a nadie más.
 *
 * Uso: node "proyecto social/ROBOT/secretaria-resumen.js"
 * Env: ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN, ZOHO_ACCOUNT_ID,
 *      WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_NUMERO_DESTINO
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { leerMailsEntrantes } from './lib/mail.js';
import { enviarTextoWhatsApp } from './lib/whatsapp.js';

const RES = join(process.cwd(), 'proyecto social', 'ROBOT', 'resultado-secretaria.json');
const NUMERO = process.env.WHATSAPP_NUMERO_DESTINO || '+5492236885095';

const res = { fecha: new Date().toISOString(), modo: 'prueba solo-lectura (NO responde mails)', ok: false, mails: 0, muestra: [], whatsapp: null, error: null };

try {
  const mails = await leerMailsEntrantes();
  const lista = Array.isArray(mails) ? mails : [];
  res.mails = lista.length;
  res.muestra = lista.slice(0, 10).map((m) => ({
    de: m.fromAddress || m.from || '',
    asunto: m.subject || m.asunto || '',
    fecha: m.receivedTime || m.received || ''
  }));

  const lineas = res.muestra.map((m, i) => `${i + 1}. ${m.asunto || '(sin asunto)'} - de ${m.de || '?'}`).join('\n');
  const texto = `PROYECTO SOCIAL - Secretaria (PRUEBA, solo lectura)\nMails entrantes: ${res.mails}\n${lineas ? '\n' + lineas : ''}\n\nNo se respondio ningun mail.`;

  const wa = await enviarTextoWhatsApp({ texto, numeroDestino: NUMERO });
  res.whatsapp = { messageId: (wa.messages && wa.messages[0] && wa.messages[0].id) || null, contacto: NUMERO };
  res.ok = true;
} catch (err) {
  res.error = String((err && err.message) || err);
  process.exitCode = 1;
}

writeFileSync(RES, JSON.stringify(res, null, 2) + '\n', 'utf-8');
console.log('[SECRETARIA] resultado guardado. ok=', res.ok, res.error || '');
