/**
 * PROYECTO SOCIAL - BUSCADOR WEB (sin API de Instagram / SIN Meta)
 * Busca tendencias web de recetas y pescados en internet abierto:
 *   - Google News RSS
 *   - Bing News RSS
 * Por las 10 ciudades y términos ya definidos (config del proyecto).
 * NO publica nada. NO usa la Graph API de Instagram.
 */

const CIUDADES = [
  { ciudad: 'Tokio', terminos: ['langostino Tokio', 'ebi Tokio', 'merluza Tokio', 'calamar Tokio', 'ika Tokio'] },
  { ciudad: 'Bangkok', terminos: ['langostino Bangkok', 'shrimp Bangkok', 'merluza Bangkok', 'calamar Bangkok'] },
  { ciudad: 'Nueva York', terminos: ['shrimp New York', 'langostino New York', 'merluza New York', 'calamar New York'] },
  { ciudad: 'Los Ángeles', terminos: ['shrimp Los Angeles', 'langostino Los Angeles', 'merluza Los Angeles', 'calamar Los Angeles'] },
  { ciudad: 'Madrid', terminos: ['langostino Madrid', 'merluza Madrid', 'calamar Madrid'] },
  { ciudad: 'Roma', terminos: ['langostino Roma', 'gamberi Roma', 'merluza Roma', 'calamar Roma'] },
  { ciudad: 'París', terminos: ['langostino París', 'crevette París', 'merluza París', 'calamar París'] },
  { ciudad: 'Londres', terminos: ['shrimp London', 'langostino London', 'merluza London', 'calamar London'] },
  { ciudad: 'Buenos Aires', terminos: ['langostino Buenos Aires', 'merluza Buenos Aires', 'calamar Buenos Aires'] },
  { ciudad: 'Moscú', terminos: ['langostino Moscú', 'shrimp Moscow', 'merluza Moscú', 'calamar Moscú'] },
];

const TERMINOS_48H = [
  'receta langostino',
  'receta gambas',
  'receta merluza',
  'receta calamar',
  'seafood recipe',
  'shrimp recipe',
  'fish recipe',
  'receta pescado',
  'tendencia langostino',
  'receta marinera',
  'food trend seafood',
  'viral recipe shrimp'
];

const MAX_POR_CONSULTA = 8;

function decodeEntities(value) {
  return String(value || '')
    .replace(/&#(\d+);/g, (_, c) => String.fromCharCode(Number(c)))
    .replace(/&#x([0-9a-f]+);/gi, (_, c) => String.fromCharCode(parseInt(c, 16)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function stripHtml(value) {
  return decodeEntities(String(value || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function extractTag(item, tag) {
  const m = item.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  if (!m) return '';
  const v = m[1].trim();
  const cdata = v.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  return cdata ? cdata[1].trim() : v;
}

function parseRss(xml, fuente, termino) {
  const items = [];
  const re = /<item>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = re.exec(xml)) !== null && items.length < MAX_POR_CONSULTA) {
    const bloque = m[1];
    const titulo = stripHtml(extractTag(bloque, 'title'));
    const link = decodeEntities(extractTag(bloque, 'link')) || decodeEntities(extractTag(bloque, 'guid'));
    const fecha = extractTag(bloque, 'pubDate');
    if (titulo && link) items.push({ termino, titulo, link, fuente, fecha });
  }
  return items;
}

async function fetchTexto(url, ms = 20000) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'FromPatagoniaSocialBot/1.0 (+https://www.frompatagoniaseafood.com.ar/)',
      Accept: 'application/rss+xml, application/xml, text/xml, text/html, */*'
    },
    signal: AbortSignal.timeout(ms)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

export async function buscarGoogleNews(termino) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(termino)}&hl=es-419&gl=AR&ceid=AR:es-419`;
  const xml = await fetchTexto(url);
  return parseRss(xml, 'Google News RSS', termino);
}

export async function buscarBingNews(termino) {
  const url = `https://www.bing.com/news/search?q=${encodeURIComponent(termino)}&format=RSS&setlang=es`;
  const xml = await fetchTexto(url);
  return parseRss(xml, 'Bing News RSS', termino);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function buscarTermino(termino) {
  const items = [];
  const errores = [];
  try {
    items.push(...await buscarGoogleNews(termino));
  } catch (e) {
    errores.push('google: ' + String((e && e.message) || e));
  }
  if (items.length < 3) {
    try {
      items.push(...await buscarBingNews(termino));
    } catch (e) {
      errores.push('bing: ' + String((e && e.message) || e));
    }
  }
  return { termino, items, errores };
}

/** Tendencias generales (12 términos). */
export async function procesarTendencias48h() {
  const consultas = [];
  const todos = [];
  for (const termino of TERMINOS_48H) {
    const r = await buscarTermino(termino);
    consultas.push({ termino, resultados: r.items.length, errores: r.errores });
    todos.push(...r.items);
    await sleep(250);
  }
  return { consultas, total: todos.length, items: todos };
}

/** Tendencias por ciudad y pescado (10 ciudades, 39 términos). */
export async function procesarTendenciasCiudades() {
  const por_ciudad = [];
  let total = 0;
  for (const { ciudad, terminos } of CIUDADES) {
    const detalle = [];
    for (const termino of terminos) {
      const r = await buscarTermino(termino);
      detalle.push({ termino, resultados: r.items.length, errores: r.errores, top: r.items.slice(0, 3) });
      total += r.items.length;
      await sleep(250);
    }
    por_ciudad.push({ ciudad, terminos: detalle, resultados: detalle.reduce((a, b) => a + b.resultados, 0) });
  }
  return { por_ciudad, total };
}
