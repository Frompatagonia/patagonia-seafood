/**
 * PROYECTO SOCIAL - Publicador Instagram / Facebook.
 *
 * Resuelve publicarInstagramFacebook() que robot-recetas.js llamaba sin tener módulo.
 * Reutiliza la MISMA lógica Graph API del publicador del sitio (scripts/social-publish.cjs):
 *   - helper graph(path, params, method) con access_token
 *   - Facebook: POST /{PAGE_ID}/feed (mensaje + link)
 *   - Instagram: contenedor + polling de status_code + media_publish
 *
 * NO duplica tokens: usa las variables de entorno que mapea el workflow
 *   FACEBOOK_ACCESS_TOKEN  (= secrets.FACEBOOK_PAGE_ACCESS_TOKEN)
 *   INSTAGRAM_ACCESS_TOKEN (= secrets.INSTAGRAM_TOKEN)
 *   PAGE_ID / IG_ID (los mismos del publicador actual)
 *
 * OJO: Instagram NO acepta un archivo local; necesita una URL pública del mp4 (videoUrl).
 * NO se ejecuta en la corrida de prueba (modo borrador).
 */

const GRAPH_VERSION = process.env.GRAPH_VERSION || 'v23.0';
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;
const PAGE_ID = process.env.PAGE_ID || '1208224315713852';
const IG_ID = process.env.IG_ID || '17841422750623274';

function token() {
  const t = process.env.FACEBOOK_ACCESS_TOKEN || process.env.INSTAGRAM_ACCESS_TOKEN || process.env.META_PAGE_TOKEN || process.env.META_TOKEN;
  if (!t || !t.trim()) throw new Error('Falta FACEBOOK_ACCESS_TOKEN / INSTAGRAM_ACCESS_TOKEN. No se publicó nada.');
  return t.trim();
}

async function graph(pathname, params = {}, method = 'GET') {
  const url = new URL(GRAPH + pathname);
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) body.set(k, String(v));
  }
  body.set('access_token', token());

  let response;
  if (method === 'GET') {
    for (const [k, v] of body) url.searchParams.set(k, v);
    response = await fetch(url);
  } else {
    response = await fetch(url, { method, body });
  }

  const text = await response.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  if (!response.ok || json.error) {
    const error = json.error || {};
    const detail = error.message || json.raw || text;
    throw new Error(`Graph ${method} ${pathname} HTTP ${response.status}: ${detail}`);
  }
  return json;
}

async function esperarContenedor(containerId) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const status = await graph(`/${containerId}`, { fields: 'status_code' });
    if (status.status_code === 'FINISHED') return;
    if (status.status_code === 'ERROR') throw new Error(`Instagram container ${containerId} terminó con error`);
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error(`Timeout esperando el contenedor de Instagram ${containerId}`);
}

/**
 * Publica en Facebook e Instagram.
 * @param {object} p
 * @param {string} p.videoUrl     URL pública del mp4 (obligatoria para IG)
 * @param {string} p.descripcion  caption / mensaje
 * @param {string} [p.link]       link para el post de Facebook
 * @returns {Promise<{facebook:string|null, instagram:string|null}>}
 */
export async function publicarInstagramFacebook({ videoUrl, descripcion, link }) {
  if (!videoUrl) {
    throw new Error('publicarInstagramFacebook necesita videoUrl pública: Instagram no puede subir un video local.');
  }
  const out = { facebook: null, instagram: null };

  const fb = await graph(`/${PAGE_ID}/feed`, { message: descripcion, link: link || videoUrl }, 'POST');
  out.facebook = fb.id;

  const container = await graph(`/${IG_ID}/media`, { media_type: 'REELS', video_url: videoUrl, caption: descripcion }, 'POST');
  await esperarContenedor(container.id);
  const published = await graph(`/${IG_ID}/media_publish`, { creation_id: container.id }, 'POST');
  out.instagram = published.id;

  return out;
}
