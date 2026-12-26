/**
 * PROYECTO SOCIAL - Zoho OAuth
 *
 * [FIX 2026-12-26] Antes tiraba solo 'Zoho no devolvio access_token' sin detalle.
 * Ahora el error incluye: HTTP status + campo error de Zoho + cuerpo completo de la respuesta
 * (con client_id / client_secret / refresh_token RECORTADOS a *** para no filtrar claves).
 *
 * Scope que necesita la Secretaria (para leer/responder mails):
 *   ZohoMail.messages.ALL  (o como minimo ZohoMail.messages.READ + ZohoMail.accounts.READ)
 */
export async function obtenerAccessTokenZoho() {
  const clientId = process.env.ZOHO_CLIENT_ID;
  const clientSecret = process.env.ZOHO_CLIENT_SECRET;
  const refreshToken = process.env.ZOHO_REFRESH_TOKEN;

  if (!clientId || !String(clientId).trim()) throw new Error('Falta ZOHO_CLIENT_ID en GitHub Secrets');
  if (!clientSecret || !String(clientSecret).trim()) throw new Error('Falta ZOHO_CLIENT_SECRET en GitHub Secrets');
  if (!refreshToken || !String(refreshToken).trim()) throw new Error('Falta ZOHO_REFRESH_TOKEN en GitHub Secrets');

  const params = new URLSearchParams({
    refresh_token: String(refreshToken).trim(),
    client_id: String(clientId).trim(),
    client_secret: String(clientSecret).trim(),
    grant_type: 'refresh_token'
  });

  const resp = await fetch('https://accounts.zoho.com/oauth/v2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString()
  });

  const texto = await resp.text();
  let data = null;
  try { data = JSON.parse(texto); } catch { data = null; }

  if (!data || !data.access_token) {
    const ocultar = (txt) => {
      let s = String(txt || '');
      for (const sec of [clientId, clientSecret, refreshToken]) {
        const v = String(sec || '').trim();
        if (v && v.length > 3) s = s.split(v).join('***');
      }
      return s;
    };
    const cuerpo = ocultar(texto).slice(0, 1200);
    const code = (data && (data.error || data.error_code)) || 'sin_campo_error';
    throw new Error(`Zoho token rechazado · HTTP ${resp.status} · error=${code} · respuesta=${cuerpo}`);
  }

  return data.access_token;
}
