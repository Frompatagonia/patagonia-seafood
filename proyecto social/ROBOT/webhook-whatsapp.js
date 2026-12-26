// ============================================
// WEBHOOK WHATSAPP CLOUD API (Cloudflare Worker)
// PROYECTO SOCIAL - From Patagonia Seafood
// Expone POST /webhook/whatsapp
// 100% nube, cero PC, cero comandos a mano
// ============================================

const STATE_PATH = 'proyecto social/ROBOT/estado-whatsapp.json';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Solo atender /webhook/whatsapp
    if (url.pathname !== '/webhook/whatsapp') {
      return new Response('Not found', { status: 404 });
    }

    // -------------------------------------------------
    // GET: Verificación del webhook por Meta (hub.challenge)
    // -------------------------------------------------
    if (request.method === 'GET') {
      const mode = url.searchParams.get('hub.mode');
      const token = url.searchParams.get('hub.verify_token');
      const challenge = url.searchParams.get('hub.challenge');

      if (mode === 'subscribe' && token === env.WHATSAPP_VERIFY_TOKEN) {
        return new Response(challenge, { status: 200 });
      }
      return new Response('Forbidden', { status: 403 });
    }

    // -------------------------------------------------
    // POST: Mensaje entrante de WhatsApp
    // -------------------------------------------------
    if (request.method === 'POST') {
      const signature = request.headers.get('x-hub-signature-256');
      if (!signature) {
        return new Response('Falta firma', { status: 401 });
      }

      const body = await request.text();
      const expected = 'sha256=' + await hmacSha256(env.WHATSAPP_APP_SECRET, body);

      if (!timingSafeEqual(signature, expected)) {
        return new Response('Firma invalida', { status: 401 });
      }

      let json;
      try { json = JSON.parse(body); } catch {
        return new Response('JSON invalido', { status: 400 });
      }

      const texto = extraerTextoWhatsApp(json);

      // Solo aceptamos SI o NO en mayusculas, todo lo demas se ignora
      if (texto === 'SI' || texto === 'NO') {
        // Guardar estado persistente en GitHub (via Contents API)
        await escribirEstadoGitHub(env, texto);

        // Disparar repository_dispatch en GitHub para que robot-publicar.yml corra
        await dispatchGitHub(env, texto);

        return new Response('OK', { status: 200 });
      }

      return new Response('Ignorado', { status: 200 });
    }

    return new Response('Method not allowed', { status: 405 });
  }
};

// -------------------- Helpers --------------------

async function hmacSha256(secret, data) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

function extraerTextoWhatsApp(json) {
  try {
    const entry = json.entry?.[0];
    if (!entry) return '';
    const change = entry.changes?.[0];
    if (!change) return '';
    const messages = change.value?.messages;
    if (!messages || messages.length === 0) return '';
    const msg = messages[0];
    if (msg.type !== 'text') return '';
    return (msg.text?.body || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

async function escribirEstadoGitHub(env, respuesta) {
  const repo = env.GITHUB_REPO;
  const path = encodeURIComponent(STATE_PATH);
  const url = `https://api.github.com/repos/${repo}/contents/${path}`;

  // Leer archivo actual para obtener SHA y conservar receta_id
  let sha = null;
  let recetaId = null;
  const getRes = await fetch(url, {
    headers: {
      Authorization: `token ${env.GH_PAT}`,
      'User-Agent': 'whatsapp-webhook'
    }
  });
  if (getRes.ok) {
    const getJson = await getRes.json();
    sha = getJson.sha;
    try {
      const actual = JSON.parse(Buffer.from(getJson.content, 'base64').toString('utf-8'));
      recetaId = actual.receta_id || null;
    } catch { /* ignorar */ }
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
      Authorization: `token ${env.GH_PAT}`,
      'User-Agent': 'whatsapp-webhook',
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

async function dispatchGitHub(env, respuesta) {
  const repo = env.GITHUB_REPO;
  const url = `https://api.github.com/repos/${repo}/dispatches`;

  await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `token ${env.GH_PAT}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'whatsapp-webhook'
    },
    body: JSON.stringify({
      event_type: 'whatsapp-respuesta',
      client_payload: { respuesta }
    })
  });
}
