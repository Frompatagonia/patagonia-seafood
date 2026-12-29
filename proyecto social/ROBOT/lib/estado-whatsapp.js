// ============================================
// LIB: ESTADO WHATSAPP (persistente en GitHub)
// PROYECTO SOCIAL - From Patagonia Seafood
//
// [FIX 2026-12-26] La rama estaba hardcodeada en 'main'. Ahora usa GH_BRANCH
// (default 'recuperado-proyecto-social') para NO escribir en main.
//
// [FIX 2026-12-29] Ruta en la API de GitHub:
//  - Antes: encodeURIComponent(STATE_PATH) convertia las "/" en "%2F"
//    (proyecto%20social%2FROBOT%2Festado-whatsapp.json) y GitHub respondia 404.
//  - Ahora: pathSeguro() codifica la ruta segmento por segmento: conserva las "/"
//    y escapa solo lo que corresponde (el espacio -> %20):
//    proyecto%20social/ROBOT/estado-whatsapp.json
//  - Se omite "sha" en el PUT cuando el archivo todavia no existe (sha null).
//  - No se cambia el flujo de ventana 24 h (ese usa lib/whatsapp.js + resultado-lupe.json).
// ============================================

const GITHUB_API = 'https://api.github.com';
const STATE_PATH = 'proyecto social/ROBOT/estado-whatsapp.json';
const BRANCH = process.env.GH_BRANCH || 'recuperado-proyecto-social';

/** Codifica la ruta segmento por segmento: conserva las "/" y escapa el espacio. */
export function pathSeguro(path = STATE_PATH) {
  return String(path).split('/').map(encodeURIComponent).join('/');
}

export async function leerEstado() {
  const repo = process.env.GH_REPO;
  const token = process.env.GH_PAT;
  if (!repo || !token) return null;

  const url = `${GITHUB_API}/repos/${repo}/contents/${pathSeguro()}?ref=${encodeURIComponent(BRANCH)}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `token ${token}`,
      'User-Agent': 'proyecto-social-robot'
    }
  });
  if (!res.ok) return null;

  const json = await res.json();
  const content = Buffer.from(json.content, 'base64').toString('utf-8');
  return JSON.parse(content);
}

export async function escribirEstado(respuesta, recetaId = null) {
  const repo = process.env.GH_REPO;
  const token = process.env.GH_PAT;
  if (!repo || !token) throw new Error('Falta GH_REPO o GH_PAT');

  const url = `${GITHUB_API}/repos/${repo}/contents/${pathSeguro()}`;

  let sha = null;
  const getRes = await fetch(`${url}?ref=${encodeURIComponent(BRANCH)}`, {
    headers: {
      Authorization: `token ${token}`,
      'User-Agent': 'proyecto-social-robot'
    }
  });
  if (getRes.ok) {
    const getJson = await getRes.json();
    sha = getJson.sha;
  }

  const payload = {
    respuesta,
    receta_id: recetaId,
    recibida: new Date().toISOString()
  };
  const content = Buffer.from(JSON.stringify(payload, null, 2)).toString('base64');

  const bodyPut = {
    message: `Estado WhatsApp: ${respuesta}`,
    content,
    branch: BRANCH
  };
  if (sha) bodyPut.sha = sha;

  await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `token ${token}`,
      'User-Agent': 'proyecto-social-robot',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(bodyPut)
  });
}

export async function limpiarEstado() {
  return escribirEstado(null, null);
}
