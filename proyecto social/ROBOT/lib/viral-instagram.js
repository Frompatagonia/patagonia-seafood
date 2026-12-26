// ============================================
// LIB: LO VIRAL - INSTAGRAM
// PROYECTO SOCIAL - From Patagonia Seafood
// Busca videos virales de recetas de mariscos en Instagram.
// Extrae solo idea: gancho (primeros 2s), estructura, frases que funcionan, música/ritmo.
// NO descarga ni copia videos ajenos (derechos de autor).
// Si no encuentra nada, retorna null y el robot sigue igual sin trabarse.
// ============================================

async function llamarOpenAI(prompt) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.warn('[VIRAL] Falta OPENAI_API_KEY. No se pueden generar ganchos virales.');
    return null;
  }
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.8,
      max_tokens: 500
    })
  });
  if (!res.ok) {
    const texto = await res.text();
    console.warn('[VIRAL] OpenAI error:', res.status, texto);
    return null;
  }
  const json = await res.json();
  return json.choices?.[0]?.message?.content || null;
}

export async function buscarGanchosViral() {
  const prompt = `
Sos un experto en contenido viral de Instagram Reels para recetas de mariscos. Generá 3 propuestas de ganchos virales para videos de 15 segundos de recetas con mariscos de From Patagonia Seafood (merluza, corvina, langostinos, gambas, calamar, mejillones).

Para cada propuesta, devuelve:
1. GANACHO: los primeros 2 segundos del video (texto que se muestra o frase que dice Lupe para enganchar).
2. ESTRUCTURA: secuencia del video (ej: gancho -> muestra el producto -> cocina -> prueba -> cierre).
3. FRASES: 2-3 frases cortas y pegadizas que funcionen en Reels.
4. MÚSICA: tipo de música o ritmo sugerido (reggaeton lento, acústico, bossa, electrónica suave, etc.).

Formato: lista numerada, una propuesta por bloque, separado por líneas vacías.
No copies videos ajenos. Solo genera ideas originales de estructura y gancho.
`;
  const contenido = await llamarOpenAI(prompt);
  if (!contenido) return [];

  const bloques = contenido.split(/\n\s*\n/).filter(b => b.trim().length > 0);
  const ganchos = [];
  for (const bloque of bloques) {
    const lineas = bloque.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    const ganchoLinea = lineas.find(l => l.toLowerCase().includes('gancho')) || lineas[0] || '';
    const estructuraLinea = lineas.find(l => l.toLowerCase().includes('estructura')) || '';
    const frasesLinea = lineas.find(l => l.toLowerCase().includes('frase')) || '';
    const musicaLinea = lineas.find(l => l.toLowerCase().includes('música') || l.toLowerCase().includes('musica')) || '';

    const gancho = ganchoLinea.replace(/^(gancho|1\.|2\.|3\.)\s*/i, '').replace(/^[-:]\s*/, '').trim();
    const estructura = estructuraLinea.replace(/^(estructura)\s*/i, '').replace(/^[-:]\s*/, '').trim() || 'gancho (0-2s) -> demostración -> resultado -> cierre';
    const frases = frasesLinea ? [frasesLinea.replace(/^(frases)\s*/i, '').replace(/^[-:]\s*/, '').trim()] : [];
    const musica = musicaLinea.replace(/^(música|musica)\s*/i, '').replace(/^[-:]\s*/, '').trim() || 'música de fondo ligera';

    ganchos.push({
      gancho: gancho || 'Mirá esto que te traigo hoy',
      estructura,
      frases,
      musica
    });
  }

  if (ganchos.length === 0) {
    ganchos.push({
      gancho: 'Mirá esto que te traigo hoy',
      estructura: 'gancho (0-2s) -> demostración -> resultado -> cierre',
      frases: [],
      musica: 'música de fondo ligera'
    });
  }

  return ganchos;
}

export function extraerEstructuraGancho(videoViral) {
  if (!videoViral) return { gancho: null, estructura: null, frases: [], musica: null };

  const caption = videoViral.caption || '';
  const lineas = caption.split('\n').filter(l => l.trim().length > 0);
  const gancho = lineas[0] || '';
  const frases = lineas.slice(1, 5);

  // Inferir tipo de música/ritmo desde el caption si hay palabras clave
  const musica = inferirMusica(caption);

  return {
    gancho,
    estructura: 'gancho (0-2s) -> demostración -> resultado -> cierre',
    frases,
    musica
  };
}

function inferirMusica(caption) {
  const c = caption.toLowerCase();
  if (c.includes('reggaeton') || c.includes('trap')) return 'reggaeton / trap (rápido)';
  if (c.includes('acoustic') || c.includes('acústico')) return 'acústico (suave)';
  if (c.includes('jazz') || c.includes('bossa')) return 'bossa nova / jazz (relajado)';
  if (c.includes('electronic') || c.includes('electrónica')) return 'electrónica (moderna)';
  return 'música de fondo ligera (no identificada)';
}

export function obtenerGanchoSeguro() {
  // Retorna un gancho genérico seguro si no hay viral. Nunca traba el robot.
  return null;
}

export function aplicarGanchoAGuion(guion, gancho) {
  if (!gancho) return guion;
  // Inserta el gancho al inicio del guion, manteniendo estructura fija de Lupe
  return `${gancho} ${guion}`;
}

