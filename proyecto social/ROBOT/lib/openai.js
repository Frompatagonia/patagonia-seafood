/**
 * PROYECTO SOCIAL - "IA" del robot (SIN OpenAI, TODO GRATIS)
 *
 * Se mantienen los MISMOS exports que la versión OpenAI para que robot-recetas.js
 * y lupe-borrador.js sigan funcionando igual:
 *   generarGuionReceta, generarFotoReceta, descargarImagen, generarVozLupe
 *
 *  - Guion : Groq API (GROQ_API_KEY). Si falta la clave -> guion de respaldo local.
 *  - Foto  : Pollinations (https://image.pollinations.ai) - SIN clave.
 *  - Voz   : Edge TTS (node-edge-tts) - SIN clave, voz femenina en español (es-AR-ElenaNeural).
 *            Fallback: Google Translate TTS (sin clave).
 */
import { writeFileSync } from 'node:fs';
import { groqChat, hayGroq } from './groq.js';

const VOZ_EDGE = process.env.EDGE_TTS_VOICE || 'es-AR-ElenaNeural';
const VOZ_EDGE_LANG = process.env.EDGE_TTS_LANG || 'es-AR';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Guion de respaldo si no hay GROQ_API_KEY (misma estructura fija). */
function guionRespaldo({ producto, receta, vino }) {
  return `Mirá esto, hoy te hago ${receta} con ${producto} de From Patagonia, mirá que pinturita, se hace despacito en sartén bien calentito con ajo, limón y perejil, que no se te pase, bien jugoso, y cuando le entrás, se te hace agua la boca, te deja con ganas de más, de mucho más, acompañalo con un ${vino} bien frío, probalas, son de From Patagonia Seafood.`;
}

export async function generarGuionReceta({ producto, receta, vino, ganchoViral }) {
  const ganchoContexto = ganchoViral
    ? `\nGANCHO VIRAL DE INSTAGRAM (usalo como inicio o inspiración del guión, sin copiar video ajeno):\n"${ganchoViral}"\n`
    : '';

  const systemPrompt = `
Sos un guionista de cocina para From Patagonia Seafood. Escribís el guión de un video de 15 segundos para Instagram/Facebook.

REGLA DE ORO: La protagonista es LUPE (actriz, no chef). 30-32 años, morena, pelo largo marrón suelto, sin pañuelo, camisa verde, cocina cálida con madera. Voz femenina argentina, cálida, sensual, sexy, más pícara, con doble sentido. SIEMPRE es la misma chica, no se cambia.

PRODUCTOS PERMITIDOS (siempre de From Patagonia, nunca de otros): merluza, corvina, langostinos, gambas, calamar, mejillones.

${ganchoContexto}

ESTRUCTURA FIJA DEL GUÍON (usá exactamente este esqueleto):
"Mirá esto, hoy te hago [NOMBRE RECETA] con [PRODUCTO] de From Patagonia, mirá que pinturita, [PASO] despacito en [SALSA] bien calentito con [AJO / LIMÓN / PEREJIL], que no se te pase, bien [JUGOSO / DORADITO], y cuando le entrás, se te hace agua la boca, te deja con ganas de más, de mucho más, acompañalo con un [VINO ARGENTINO] bien frío, probalas, son de From Patagonia Seafood."

FRASES FIJAS OBLIGATORIAS (incluir al menos 3): Mirá esto, mirá que pinturita, despacito, bien calentito, bien jugoso, se te hace agua la boca, te deja con ganas de más, de mucho más.
CIERRE FIJO: Probalas, son de From Patagonia Seafood.
PALABRA PROHIBIDA: CHE (nunca usarla).

El guión debe sonar a Lupe hablando, sensual y pícara, vendiendo el producto. Máximo 90 palabras (15 segundos). En castellano rioplatense.
`;

  const userPrompt = `
Producto: ${producto}
Receta: ${receta}
Vino argentino sugerido: ${vino}
${ganchoViral ? 'Gancho viral de Instagram para inspirar el inicio: ' + ganchoViral : ''}

Escribí SOLO el guión que dice Lupe, siguiendo la estructura fija y las reglas arriba. Nada de markdown, nada de explicación extra.`;

  if (!hayGroq()) {
    console.warn('[IA] Sin GROQ_API_KEY: se usa guion de respaldo local.');
    return guionRespaldo({ producto, receta, vino });
  }

  const contenido = await groqChat(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ],
    { temperature: 0.7, max_tokens: 400 }
  );
  return String(contenido || '').trim();
}

/** Foto con Pollinations (gratis, sin clave). Devuelve la URL de la imagen. */
export async function generarFotoReceta({ producto, plato, utensilio = 'sartén' }) {
  const prompt = `Misma mujer, misma fisonomía: Lupe, 30-32 años, morena, pelo largo marrón suelto sin pañuelo, camisa verde, cocina cálida con madera. Ella cocina ${plato} con ${producto} de From Patagonia en un ${utensilio}. Foto realista, estilo fotografía comercial de comida, vertical 9:16, iluminación cálida y hogareña, Lupe sonríe con picardía mirando a cámara, listo para Instagram Reel. Sin texto, sin logos.`;
  const seed = Math.floor(Math.random() * 1000000);
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1024&height=1792&nologo=true&model=flux&seed=${seed}`;
}

/** Descarga la imagen a disco (con reintentos). */
export async function descargarImagen(url, destino) {
  let ultimo = null;
  for (let intento = 1; intento <= 3; intento += 1) {
    try {
      const resp = await fetch(url, {
        headers: { 'User-Agent': 'FromPatagoniaSocialBot/1.0 (+https://www.frompatagoniaseafood.com.ar/)' },
        signal: AbortSignal.timeout(120000)
      });
      const ct = resp.headers.get('content-type') || '';
      if (!resp.ok || !ct.startsWith('image/')) {
        throw new Error(`Pollinations HTTP ${resp.status} content-type=${ct}`);
      }
      const buf = Buffer.from(await resp.arrayBuffer());
      writeFileSync(destino, buf);
      return destino;
    } catch (e) {
      ultimo = e;
      console.warn('[IA] descargarImagen intento', intento, 'falló:', e.message);
      await sleep(4000);
    }
  }
  throw ultimo || new Error('No se pudo descargar la imagen');
}

/** Voz de Lupe: Edge TTS (gratis, sin clave), voz femenina en español. */
export async function generarVozLupe({ guion, destino }) {
  const texto = String(guion || '').trim();
  if (!texto) throw new Error('generarVozLupe: guion vacío');

  let ultimo = null;

  // 1) Edge TTS (node-edge-tts)
  try {
    const { EdgeTTS } = await import('node-edge-tts');
    const tts = new EdgeTTS({
      voice: VOZ_EDGE,
      lang: VOZ_EDGE_LANG,
      outputFormat: 'audio-24khz-48kbitrate-mono-mp3',
      timeout: 45000
    });
    await tts.ttsPromise(texto, destino);
    return destino;
  } catch (e) {
    ultimo = e;
    console.warn('[IA] Edge TTS falló:', e.message);
  }

  // 2) Fallback: Google Translate TTS (sin clave)
  try {
    const limpio = texto.replace(/[*_#\n]+/g, ' ').replace(/\s+/g, ' ').trim();
    const trozos = [];
    for (let i = 0; i < limpio.length; i += 180) trozos.push(limpio.slice(i, i + 180));
    const buffers = [];
    for (const t of trozos) {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(t)}&tl=es&client=tw-ob`;
      const r = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        signal: AbortSignal.timeout(30000)
      });
      const ct = r.headers.get('content-type') || '';
      if (!r.ok || !ct.includes('audio')) throw new Error(`Google TTS HTTP ${r.status} ${ct}`);
      buffers.push(Buffer.from(await r.arrayBuffer()));
      await sleep(300);
    }
    writeFileSync(destino, Buffer.concat(buffers));
    return destino;
  } catch (e) {
    console.warn('[IA] Google TTS falló:', e.message);
    ultimo = e;
  }

  throw new Error('No se pudo generar la voz (Edge TTS y Google TTS fallaron): ' + ((ultimo && ultimo.message) || ''));
}
