import { obtenerAccessTokenZoho } from './zoho.js';
import { join } from 'node:path';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const ZOHO_ACCOUNT_ID = process.env.ZOHO_ACCOUNT_ID;
const BORRADOR_DIR = join(process.cwd(), 'proyecto social', 'ROBOT', 'borradores');

function asegurarDir() {
  if (!existsSync(BORRADOR_DIR)) mkdirSync(BORRADOR_DIR, { recursive: true });
}

/** Lee los mails entrantes de Zoho.
 *  [FIX 2026-12-26] Authorization estaba escrito sin la backtick de apertura:
 *  `Authorization: ZOHO-oauthtoken ${token}` -> SyntaxError que rompía TODO el módulo.
 */
export async function leerMailsEntrantes() {
  const token = await obtenerAccessTokenZoho();
  if (!ZOHO_ACCOUNT_ID) throw new Error('Falta ZOHO_ACCOUNT_ID en GitHub Secrets');
  const url = `https://mail.zoho.com/api/accounts/${ZOHO_ACCOUNT_ID}/messages`;
  const resp = await fetch(url, { headers: { Authorization: `Zoho-oauthtoken ${token}` } });
  if (!resp.ok) throw new Error(`Zoho Mail error: ${resp.status}`);
  const data = await resp.json();
  return data.data || [];
}

/** Prepara un borrador de respuesta para un mail entrante. */
export function prepararBorrador(mail) {
  return {
    para: mail.fromAddress || mail.from || '',
    asunto: `Re: ${mail.subject || 'Sin asunto'}`,
    fecha: new Date().toISOString(),
    texto: mail.summary || mail.subject || 'Mail nuevo para revisar',
    resumen: mail.subject || 'Tenes un mail nuevo para revisar',
    estado: 'borrador',
    mailOriginal: { from: mail.fromAddress || mail.from || '', subject: mail.subject || '' }
  };
}

/** Guarda el borrador en un archivo local dentro de proyecto social/ROBOT/borradores. */
export async function guardarBorrador(borrador) {
  asegurarDir();
  const nombre = `borrador-${Date.now()}.json`;
  const ruta = join(BORRADOR_DIR, nombre);
  writeFileSync(ruta, JSON.stringify(borrador, null, 2));
  return ruta;
}

/** Envía un mail (solo se usa cuando el usuario responde SI). */
export async function enviarMail(borrador) {
  const token = await obtenerAccessTokenZoho();
  if (!ZOHO_ACCOUNT_ID) throw new Error('Falta ZOHO_ACCOUNT_ID en GitHub Secrets');
  const url = `https://mail.zoho.com/api/accounts/${ZOHO_ACCOUNT_ID}/messages`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Zoho-oauthtoken ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fromAddress: process.env.ZOHO_FROM || '', toAddress: borrador.para, subject: borrador.asunto, content: borrador.texto })
  });
  if (!resp.ok) throw new Error(`Zoho Mail enviar error: ${resp.status}`);
  return await resp.json();
}
