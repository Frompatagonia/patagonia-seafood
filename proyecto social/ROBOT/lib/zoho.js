export async function obtenerAccessTokenZoho() {
  const clientId = process.env.ZOHO_CLIENT_ID;
  const clientSecret = process.env.ZOHO_CLIENT_SECRET;
  const refreshToken = process.env.ZOHO_REFRESH_TOKEN;
  if (!clientId) throw new Error('Falta ZOHO_CLIENT_ID en GitHub Secrets');
  if (!clientSecret) throw new Error('Falta ZOHO_CLIENT_SECRET en GitHub Secrets');
  if (!refreshToken) throw new Error('Falta ZOHO_REFRESH_TOKEN en GitHub Secrets');
  const params = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'refresh_token'
  });
  const resp = await fetch('https://accounts.zoho.com/oauth/v2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString()
  });
  if (!resp.ok) throw new Error(` Zoho token error: ${resp.status}`);
  const data = await resp.json();
  if (!data.access_token) throw new Error('Zoho no devolvió access_token');
  return data.access_token;
}