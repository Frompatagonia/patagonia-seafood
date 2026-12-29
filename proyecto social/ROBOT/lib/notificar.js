/**
 * PROYECTO SOCIAL - Avisos cuando la ventana de WhatsApp 24h está cerrada.
 *
 * Orden de canales (el primero que exista):
 *   1) Telegram  -> TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID (o TELEGRAM_CHAT)
 *   2) Mail Zoho -> ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN, ZOHO_ACCOUNT_ID, ZOHO_FROM
 *   3) Fallback  -> console.log (queda en log-lupe.txt / resultado-lupe.json)
 *
 * Nunca lanza excepción: devuelve { canal, ok }.
 * No imprime tokens.
 *
 * [FIX 2026-12-29] Se envuelve todo en try/catch para que un fallo inesperado del aviso
 * no corte el flujo del borrador. Si un canal falla, prueba el siguiente; si no hay
 * ninguna credencial cargada, deja log y sigue.
 */
export async function avisarPendiente(texto) {
  const msg = String(texto || '').slice(0, 3900);

  try {
    const tgToken = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const tgChat = String(process.env.TELEGRAM_CHAT_ID || process.env.TELEGRAM_CHAT || '').trim();
    if (tgToken && tgChat) {
      try {
        const res = await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: tgChat, text: msg })
        });
        if (res.ok) {
          console.log('[AVISO] Borrador pendiente avisado por Telegram.');
          return { canal: 'telegram', ok: true };
        }
        console.warn('[AVISO] Telegram HTTP', res.status);
      } catch (e) {
        console.warn('[AVISO] Telegram error:', String((e && e.message) || e));
      }
    }

    const hayZoho = ['ZOHO_CLIENT_ID', 'ZOHO_CLIENT_SECRET', 'ZOHO_REFRESH_TOKEN', 'ZOHO_ACCOUNT_ID', 'ZOHO_FROM']
      .every((k) => !!String(process.env[k] || '').trim());
    if (hayZoho) {
      try {
        const { enviarMail } = await import('./mail.js');
        await enviarMail({
          para: process.env.AVISO_MAIL || process.env.ZOHO_FROM,
          asunto: 'Lupe: borrador pendiente (ventana WhatsApp 24h cerrada)',
          texto: msg
        });
        console.log('[AVISO] Borrador pendiente avisado por mail (Zoho).');
        return { canal: 'mail', ok: true };
      } catch (e) {
        console.warn('[AVISO] mail error:', String((e && e.message) || e));
      }
    }

    console.log('[AVISO PENDIENTE] ' + msg);
    return { canal: 'log', ok: true };
  } catch (e) {
    console.warn('[AVISO] error inesperado:', String((e && e.message) || e));
    console.log('[AVISO PENDIENTE] ' + msg);
    return { canal: 'log', ok: true, error: String((e && e.message) || e) };
  }
}
