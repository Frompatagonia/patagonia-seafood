/**
 * OpenAI wrapper para el robot de recetas del PROYECTO SOCIAL.
 * Encapsula: GPT (guión de receta), DALL-E 3 (foto de Lupe) y TTS (voz de Lupe).
 *
 * Las claves nunca van escritas acá. Se leen de variables de entorno / GitHub Secrets:
 *   OPENAI_API_KEY
 *
 * Importante (según robot-recetas.txt):
 *   - La llave de IA no se escribe en ningún archivo, queda en GitHub Secrets como OPENAI_API_KEY.
 *   - Sin esa llave, el robot no puede generar guión, voz ni foto.
 */

import { createWriteStream } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { OpenAI } from 'openai';

const apiKey = process.env.OPENAI_API_KEY;
if (!apiKey) {
  throw new Error('Falta OPENAI_API_KEY. Agregala en GitHub Secrets / variables de entorno antes de correr el robot.');
}

const openai = new OpenAI({ apiKey });

/**
 * Genera el guión de la receta con OpenAI (GPT), adaptado a nuestros productos.
 * Estructura fija del guión (según robot-recetas.txt):
 *   Mirá esto, hoy te hago [NOMBRE RECETA] con [PRODUCTO] de From Patagonia,
 *   mirá que pinturita, [PASO] despacito en [SALSA] bien calentito con [AJO/LIMON/PEREJIL],
 *   que no se te pase, bien [JUGOSO/DORADITO], y cuando le entrás, se te hace agua la boca,
 *   te deja con ganas de más, de mucho más, acompañalo con un [VINO ARGENTINO] bien frío,
 *   probalas, son de From Patagonia Seafood.
 *
 * Reglas fijas: prohibido CHE. Frases fijas obligatorias. Cierre fijo.
 * Siempre productos de From Patagonia: merluza, corvina, langostinos, gambas, calamar, mejillones.
 */
export async function generarGuionReceta({ producto, receta, vino, ganchoViral }) {
  const ganchoContexto = ganchoViral
    ? `\nGANCHO VIRAL DE INSTAGRAM (usalo como inicio o inspiración del guión, sin copiar video ajeno):\n"${ganchoViral}"\n`
    : '';

  const systemPrompt = `
Sos un guionista de cocina para From Patagonia Seafood. Escribís el guión de un video de 15 segundos para Instagram/Facebook.

REGLA DE ORO: La protagonista es LUPE (actriz, no chef). 30-32 años, morena, pelo largo marrón suelto, sin pañuelo, camisa verde, cocina cálida con madera. Voz femenina argentina, cálida, sensual, sexy, más pícara, con doble sentido. SIEMPRE es la misma chica, no se cambia.

PRODUCTOS PERMITIDOS (siempre de From Patagonia, nunca de otros): merluza, corvina, langostinos, gambas, calamar, mejillones.
Si el producto de la receta no es uno de estos, reemplazalo por el equivalente nuestro (pescado blanco -> merluza/corvina; camarón/langostino -> langostino/gambas; marisco -> calamar/mejillones).

${ganchoContexto}

ESTRUCTURA FIJA DEL GUÍÓN (usá exactamente este esqueleto):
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
  const completion = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ],
    temperature: 0.7,
    max_tokens: 300
  });

  return completion.choices[0].message.content.trim();
}

/**
 * Genera la foto de la receta con DALL-E 3.
 * La fisonomía de Lupe se mantiene mediante un prompt descriptivo consistente (misma mujer, misma foto de referencia).
 * Las cosas de cocina y la ropa varían; el sartén y el producto varían según la receta.
 * Vertical 9:16 para Reel/Historia.
 */
export async function generarFotoReceta({ producto, plato, utensilio = 'sartén' }) {
  const prompt = `
Misma mujer, misma fisonomía: Lupe, 30-32 años, morena, pelo largo marrón suelto sin pañuelo, camisa verde, cocina cálida con madera. Ella cocina ${plato} con ${producto} de From Patagonia en un ${utensilio}. Foto realista, estilo fotografía comercial de comida, vertical 9:16, iluminación cálida y hogareña, Lupe sonríe con picardía mirando a cámara, listo para Instagram Reel. Sin texto, sin logos. Lupe es siempre la misma persona en todas las recetas (consistencia de rostro y aspecto).`;

  const imagen = await openai.images.generate({
    model: 'dall-e-3',
    prompt,
    n: 1,
    size: '1024x1792', // vertical 9:16 aprox, ideal para Reels/Historias
    quality: 'hd',
    style: 'vivid'
  });

  return imagen.data[0].url;
}

/**
 * Descarga la imagen generada por DALL-E a disco.
 */
export async function descargarImagen(url, destino) {
  const resp = await fetch(url);
  if (!resp.ok || !resp.body) throw new Error('No se pudo descargar la imagen generada');
  await pipeline(resp.body, createWriteStream(destino));
  return destino;
}

/**
 * Genera la voz de Lupe con OpenAI TTS.
 * Voz femenina argentina, cálida, sensual, sexy, pícara.
 * Devuelve la ruta del archivo de audio MP3.
 */
export async function generarVozLupe({ guion, destino }) {
  const mp3 = await openai.audio.speech.create({
    model: 'tts-1',
    voice: 'alloy',
    input: guion
  });

  const buffer = Buffer.from(await mp3.arrayBuffer());
  writeFileSync(destino, buffer);
  return destino;
}
