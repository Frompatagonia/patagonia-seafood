/**
 * PROYECTO SOCIAL - Robot Secretaria (Google Contacts)
 * From Patagonia Seafood
 *
 * Lee y escribe contactos de Google Contacts.
 * Usado por la secretaria para buscar contactos por nombre o empresa
 * cuando el usuario no tiene todos los datos en la cabeza.
 *
 * Todo se lee de process.env (GitHub Secrets / variables de entorno).
 * Nunca se escriben claves ni valores de credenciales en el código.
 *
 * Llaves necesarias (nombres, sin valores):
 *   GOOGLE_CLIENT_ID
 *   GOOGLE_CLIENT_SECRET
 *   GOOGLE_REFRESH_TOKEN
 *
 * Endpoints reales (no inventados):
 *   - OAuth token: POST https://oauth2.googleapis.com/token
 *   - Buscar contactos: GET https://people.googleapis.com/v1/people:searchContacts
 *   - Listar contactos: GET https://people.googleapis.com/v1/people/me/connections
 *   - Crear contacto: POST https://people.googleapis.com/v1/people:createContact
 *   - Scopes: readonly para leer, contacts completo para escribir
 */

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const GOOGLE_REFRESH_TOKEN = process.env.GOOGLE_REFRESH_TOKEN;

const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_SCOPE_READONLY = 'https://www.googleapis.com/auth/contacts.readonly';
const GOOGLE_SCOPE_WRITE = 'https://www.googleapis.com/auth/contacts';

function faltaVariables() {
  const faltantes = [];
  if (!GOOGLE_CLIENT_ID) faltantes.push('GOOGLE_CLIENT_ID');
  if (!GOOGLE_CLIENT_SECRET) faltantes.push('GOOGLE_CLIENT_SECRET');
  if (!GOOGLE_REFRESH_TOKEN) faltantes.push('GOOGLE_REFRESH_TOKEN');
  return faltantes;
}

/**
 * Obtiene access_token de Google OAuth2 usando refresh_token.
 * Endpoint real: POST https://oauth2.googleapis.com/token
 * Params: grant_type=refresh_token, client_id, client_secret, refresh_token
 * Scope: se pasa según el uso (readonly o write).
 */
async function obtenerAccessTokenGoogle(scope = GOOGLE_SCOPE_READONLY) {
  const faltantes = faltaVariables();
  if (faltantes.length > 0) {
    throw new Error(
      `[GOOGLE CONTACTS] Faltan variables de entorno: ${faltantes.join(', ')}. ` +
      `Agregalas en GitHub Secrets y volvé a correr.`
    );
  }

  const body = new URLSearchParams();
  body.append('grant_type', 'refresh_token');
  body.append('client_id', GOOGLE_CLIENT_ID);
  body.append('client_secret', GOOGLE_CLIENT_SECRET);
  body.append('refresh_token', GOOGLE_REFRESH_TOKEN);

  const resp = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: body.toString()
  });

  const texto = await resp.text();
  let json;
  try {
    json = JSON.parse(texto);
  } catch {
    json = { raw: texto };
  }

  if (!resp.ok) {
    throw new Error(
      `[GOOGLE CONTACTS] Error ${resp.status} obteniendo access_token de Google: ${JSON.stringify(json)}`
    );
  }

  if (!json.access_token) {
    throw new Error(
      `[GOOGLE CONTACTS] La respuesta no trae access_token. Respuesta: ${JSON.stringify(json)}`
    );
  }

  return json.access_token;
}

/**
 * Busca un contacto en Google Contacts por nombre, empresa o teléfono.
 * La secretaria busca sola porque el usuario no tiene todos los datos en la cabeza.
 *
 * Endpoint real: GET https://people.googleapis.com/v1/people:searchContacts
 * Query: query=..., readMask=names,emailAddresses,phoneNumbers,organizations
 * Header: Authorization: Bearer + access_token
 * Scope: https://www.googleapis.com/auth/contacts.readonly
 */
export async function buscarContacto(termino) {
  if (!termino || typeof termino !== 'string') {
    throw new Error('[GOOGLE CONTACTS] Falta término de búsqueda (nombre, empresa o teléfono).');
  }

  const accessToken = await obtenerAccessTokenGoogle(GOOGLE_SCOPE_READONLY);

  const url = new URL('https://people.googleapis.com/v1/people:searchContacts');
  url.searchParams.append('query', termino);
  url.searchParams.append('readMask', 'names,emailAddresses,phoneNumbers,organizations');

  const resp = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    }
  });

  const texto = await resp.text();
  let json;
  try {
    json = JSON.parse(texto);
  } catch {
    json = { raw: texto };
  }

  if (!resp.ok) {
    throw new Error(
      `[GOOGLE CONTACTS] Error ${resp.status} buscando contacto: ${JSON.stringify(json)}`
    );
  }

  return json;
}

/**
 * Obtiene la lista de contactos de Google Contacts.
 *
 * Endpoint real: GET https://people.googleapis.com/v1/people/me/connections
 * Query: personFields=names,emailAddresses,phoneNumbers,organizations
 * Header: Authorization: Bearer + access_token
 * Scope: https://www.googleapis.com/auth/contacts.readonly
 */
export async function obtenerContactos() {
  const accessToken = await obtenerAccessTokenGoogle(GOOGLE_SCOPE_READONLY);

  const url = new URL('https://people.googleapis.com/v1/people/me/connections');
  url.searchParams.append('personFields', 'names,emailAddresses,phoneNumbers,organizations');

  const resp = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    }
  });

  const texto = await resp.text();
  let json;
  try {
    json = JSON.parse(texto);
  } catch {
    json = { raw: texto };
  }

  if (!resp.ok) {
    throw new Error(
      `[GOOGLE CONTACTS] Error ${resp.status} obteniendo contactos: ${JSON.stringify(json)}`
    );
  }

  return json;
}

/**
 * Guarda o crea un contacto en Google Contacts.
 *
 * Endpoint real: POST https://people.googleapis.com/v1/people:createContact
 * Header: Authorization: Bearer + access_token
 * Cuerpo: datos del contacto (names, emailAddresses, phoneNumbers, organizations, etc.)
 * Scope: https://www.googleapis.com/auth/contacts (no readonly, porque se escribe)
 */
export async function guardarContacto(datos) {
  if (!datos || typeof datos !== 'object') {
    throw new Error('[GOOGLE CONTACTS] Falta datos del contacto para guardar.');
  }

  const accessToken = await obtenerAccessTokenGoogle(GOOGLE_SCOPE_WRITE);

  const resp = await fetch('https://people.googleapis.com/v1/people:createContact', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(datos)
  });

  const texto = await resp.text();
  let json;
  try {
    json = JSON.parse(texto);
  } catch {
    json = { raw: texto };
  }

  if (!resp.ok) {
    throw new Error(
      `[GOOGLE CONTACTS] Error ${resp.status} guardando contacto: ${JSON.stringify(json)}`
    );
  }

  return json;
}