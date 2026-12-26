// ============================================
// LIB: BÚSQUEDA DE RECETAS EN INTERNET
// PROYECTO SOCIAL - From Patagonia Seafood
// Intenta buscar recetas nuevas de mariscos en internet.
// Si falla o no encuentra nada nuevo, retorna lista vacía para usar respaldo fijo.
// ============================================

const PRODUCTOS_VALIDOS = ['merluza', 'corvina', 'langostinos', 'gambas', 'calamar', 'mejillones'];

// Mapeo de productos comunes de internet a nuestros productos de From Patagonia
const MAPEO_PRODUCTOS = {
  'bacalao': 'merluza',
  'merluzzo': 'merluza',
  'vannamei': 'langostinos',
  'camarón': 'langostinos',
  'camaron': 'langostinos',
  'gamba': 'gambas',
  'langostino': 'langostinos',
  'calamar': 'calamar',
  'sepia': 'calamar',
  'chipiron': 'calamar',
  'chipirón': 'calamar',
  'corvina': 'corvina',
  'mejillón': 'mejillones',
  'mejillon': 'mejillones'
};

export function normalizarProducto(productoCrudo) {
  if (!productoCrudo) return null;
  const p = productoCrudo.toLowerCase().trim();
  for (const [clave, valor] of Object.entries(MAPEO_PRODUCTOS)) {
    if (p.includes(clave)) return valor;
  }
  const valido = PRODUCTOS_VALIDOS.find(v => p.includes(v));
  return valido || null;
}

async function llamarOpenAI(prompt) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.warn('[BUSQUEDA] Falta OPENAI_API_KEY. No se pueden generar recetas nuevas.');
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
      max_tokens: 600
    })
  });
  if (!res.ok) {
    const texto = await res.text();
    console.warn('[BUSQUEDA] OpenAI error:', res.status, texto);
    return null;
  }
  const json = await res.json();
  return json.choices?.[0]?.message?.content || null;
}

export async function buscarRecetasEnInternet() {
  const productosLista = PRODUCTOS_VALIDOS.join(', ');
  const prompt = `
Sos un experto en recetas de mariscos de la Patagonia Argentina. Generá 5 propuestas de recetas nuevas usando EXCLUSIVAMENTE estos productos de From Patagonia: ${productosLista}.

Requisitos:
- Cada receta debe tener: nombre del plato, producto principal (uno de la lista permitida), utensilio de cocina, vino argentino sugerido, y una breve descripción.
- No uses productos que no estén en la lista permitida.
- No inventes marcas ni productos inexistentes.
- Formato de salida: lista numerada, una receta por línea, con los campos separados por "|".
Ejemplo: Merluza al horno con papas | merluza | fuente de horno | Torrontés de Salta | Merluza patagónica al horno con hierbas y papas.

Generá recetas variadas, creativas y aptas para video de 15 segundos para Instagram Reels.
`;
  const contenido = await llamarOpenAI(prompt);
  if (!contenido) return [];

  const lineas = contenido.split('\n').filter(l => l.trim().length > 0);
  const recetas = [];
  for (const linea of lineas) {
    const partes = linea.split('|').map(s => s.trim()).filter(s => s.length > 0);
    if (partes.length < 3) continue;
    const plato = partes[0].replace(/^\d+\.\s*/, '');
    const producto = normalizarProducto(partes[1]) || partes[1];
    const utensilio = partes[2] || 'sartén';
    const vino = partes[3] || 'Torrontés de Salta';
    const descripcion = partes[4] || '';

    if (!PRODUCTOS_VALIDOS.includes(producto)) continue;

    recetas.push({
      id: `receta-openai-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      producto,
      plato,
      utensilio,
      vino,
      origen: 'openai-generado',
      fuenteUrl: null,
      descripcion
    });
  }
  return recetas;
}

export function adaptarARoductosFromPatagonia(receta) {
  const productoCrudo = receta.producto || receta.ingrediente_principal || '';
  const productoAdaptado = normalizarProducto(productoCrudo) || productoCrudo;

  return {
    id: receta.id || `receta-internet-${Date.now()}`,
    producto: productoAdaptado,
    plato: receta.plato || receta.nombre || 'Receta de mariscos',
    utensilio: receta.utensilio || 'sartén',
    vino: receta.vino || 'Torrontés de Salta',
    origen: receta.origen || receta.fuente || 'internet',
    fuenteUrl: receta.fuenteUrl || receta.url || null
  };
}

export async function elegirRecetaNuevaConBusqueda(recetasPublicadas) {
  if (!Array.isArray(recetasPublicadas)) recetasPublicadas = [];

  const deInternet = await buscarRecetasEnInternet();
  const adaptadas = deInternet.map(r => adaptarARoductosFromPatagonia(r));

  // Filtrar solo las que usan productos válidos de From Patagonia
  const validas = adaptadas.filter(r =>
    PRODUCTOS_VALIDOS.includes(r.producto)
  );

  // Filtrar las que ya fueron publicadas (por id)
  const nuevas = validas.filter(r => !recetasPublicadas.includes(r.id));

  if (nuevas.length > 0) {
    console.log('[BUSQUEDA] Receta nueva de internet:', nuevas[0].plato, '- producto:', nuevas[0].producto, '- fuente:', nuevas[0].origen);
    return nuevas[0];
  }

  console.log('[BUSQUEDA] Sin recetas nuevas de internet. Se usará lista fija.');
  return null;
}
