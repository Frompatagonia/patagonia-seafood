// ============================================
// LIB: ESTADO WHATSAPP (persistente en GitHub)
// PROYECTO SOCIAL - From Patagonia Seafood
// Lee / escribe SI / NO / vacio sin depender de archivo local del PC
// Usa GitHub Contents API (funciona en Cloudflare Worker y en GitHub Actions)
// ============================================

const GITHUB_API = 'https://api.github.com';
const STATE_PATH = 'proyecto social/ROBOT/estado-whatsapp.json';

export async function leerEstado() {
  const repo = process.env.GH_REPO;
  const token = process.env.GH_PAT;
  if (!repo || !token) return null;

  const url = `${GITHUB_API}/repos/${repo}/contents/${encodeURIComponent(STATE_PATH)}`;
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

  const url = `${GITHUB_API}/repos/${repo}/contents/${encodeURIComponent(STATE_PATH)}`;

  // Obtener SHA actual (requerido para actualizar)
  let sha = null;
  const getRes = await fetch(url, {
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

  await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `token ${token}`,
      'User-Agent': 'proyecto-social-robot',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      message: `Estado WhatsApp: ${respuesta}`,
      content,
      sha,
      branch: 'main'
    })
  });
}

export async function limpiarEstado() {
  return escribirEstado(null, null);
}
