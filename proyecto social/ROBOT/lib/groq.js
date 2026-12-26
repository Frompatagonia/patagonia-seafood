/**
 * PROYECTO SOCIAL - Groq (texto / guion) - GRATIS
 * API compatible OpenAI: https://api.groq.com/openai/v1/chat/completions
 * Clave: process.env.GROQ_API_KEY (GitHub Secrets).
 */
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

const MODELOS = []
  .concat(process.env.GROQ_MODEL ? [process.env.GROQ_MODEL] : [])
  .concat(['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']);

export function hayGroq() {
  const k = process.env.GROQ_API_KEY;
  return !!(k && String(k).trim());
}

export async function groqChat(messages, { temperature = 0.7, max_tokens = 600 } = {}) {
  const key = process.env.GROQ_API_KEY;
  if (!key || !String(key).trim()) {
    throw new Error('Falta GROQ_API_KEY en GitHub Secrets (guion).');
  }

  let ultimoError = null;
  for (const modelo of MODELOS) {
    try {
      const res = await fetch(GROQ_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${String(key).trim()}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ model: modelo, messages, temperature, max_tokens }),
        signal: AbortSignal.timeout(60000)
      });
      const texto = await res.text();
      let json = null;
      try { json = JSON.parse(texto); } catch { json = null; }

      if (!res.ok || !json || !json.choices) {
        const detalle = json && json.error
          ? (json.error.message || JSON.stringify(json.error))
          : String(texto || '').slice(0, 400);
        ultimoError = new Error(`Groq HTTP ${res.status} (${modelo}): ${detalle}`);
        if (res.status === 401 || res.status === 403) throw ultimoError; // clave invalida: no seguir
        continue; // probar el siguiente modelo
      }
      return json.choices[0].message.content;
    } catch (e) {
      ultimoError = e;
    }
  }
  throw ultimoError || new Error('Groq: no se pudo generar el texto.');
}
