














function extractImageFromHtml(html) {
  const metaRegex = /<meta\b[^>]*>/gi;
  let twitterImage = null;
  for (const tag of html.matchAll(metaRegex)) {
    const t = tag[0];
    const attr = (name) => {
      const m = t.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'));
      return m ? m[1] : null;
    };
    const property = attr('property') || attr('name');
    const content = attr('content');
    if (!content) continue;
    if (property === 'og:image') return content;
    if (property === 'twitter:image' && !twitterImage) twitterImage = content;
  }
  return twitterImage;
}



async function publishNews(item, state) {
  const key = newsKey(item);
  const entry = state.postedNews[key] || {
    title: item.titulo,
    date: item.fecha,
    url: item.url || null
  };
  const caption = newsCaption(item, false);

  if (DRY_RUN) {
    log('DRY RUN noticia:', item.titulo);
    log(caption);
    log('Imagen Instagram:', NEWS_IMAGE_URL);
    return;
  }

  await resolvePageToken();

  if (!entry.facebook) {
    log('Publicando en Facebook:', item.titulo);
    const id = await publishFacebook(caption, item.url || SITE_URL + 'informacion/');
    entry.facebook = { id, at: new Date().toISOString() };
    state.postedNews[key] = entry;
    state.lastNewsPostDate = entry.facebook.at;
    saveState(state);
    log('Facebook OK:', id);
  } else {
    log('Facebook ya publicado:', entry.facebook.id);
  }

  if (!entry.instagram) {
    log('Publicando en Instagram:', item.titulo);
    try {
      const imageUrl = await resolveNewsImage(item);
      const id = await publishInstagram(imageUrl, newsCaption(item, true));
      entry.instagram = { id, at: new Date().toISOString() };
      state.postedNews[key] = entry;
      state.lastNewsPostDate = entry.instagram.at;
      saveState(state);
      log('Instagram OK:', id);
    } catch (error) {
      log('Instagram falló:', error.message);
      throw error;
    }
  } else {
    log('Instagram ya publicado:', entry.instagram.id);
  }
}

function newsDue(state) {
  if (FORCE) return true;
  if (!state.lastNewsPostDate) return true;
  const last = new Date(state.lastNewsPostDate).getTime();
  if (Number.isNaN(last)) return true;
  const minimumHours = Number(process.env.NEWS_MIN_INTERVAL_HOURS || 8);
  return Date.now() - last >= minimumHours * 60 * 60 * 1000;
}

function productDue(state) {
  if (FORCE) return true;
  if (!state.lastProductPostDate) return true;
  const last = new Date(state.lastProductPostDate).getTime();
  if (Number.isNaN(last)) return true;
  return Date.now() - last >= 44 * 60 * 60 * 1000;
}

function selectProduct(state) {
  const lastIndex = PRODUCTS.findIndex((p) => p.key === state.lastProductKey);
  if (lastIndex >= 0) return PRODUCTS[(lastIndex + 1) % PRODUCTS.length];
  return PRODUCTS[Math.floor(Date.now() / 86400000) % PRODUCTS.length];
}

async function publishProduct(product, state) {
  const imageUrl = SITE_URL + product.image;
  const caption = productCaption(product);

  if (DRY_RUN) {
    log('DRY RUN producto:', product.name);
    log(caption);
    log('Imagen:', imageUrl);
    return;
  }

  await resolvePageToken();

  if (!NO_FACEBOOK) {
    log('Publicando producto en Facebook:', product.name);
    const id = await publishFacebook(caption, SITE_URL + 'catalogo/');
    log('Facebook OK:', id);
  }

  if (!NO_INSTAGRAM) {
    log('Publicando producto en Instagram:', product.name);
    const id = await publishInstagram(imageUrl, caption);
    log('Instagram OK:', id);
  }

  state.lastProductPostDate = new Date().toISOString();
  state.lastProductKey = product.key;
  saveState(state);
}

async function main() {
  const state = loadState();
  const news = loadNews();
  log(`Modo: ${MODE}${DRY_RUN ? ' (dry run)' : ''}. Noticias: ${news.length}.`);

  if (MODE === 'test') {
    const latest = news[0];
    if (!latest) throw new Error('No hay noticias en data/noticias.json');
    const key = newsKey(latest);
    const entry = state.postedNews[key];
    if (!FORCE && entry && entry.facebook && entry.instagram) {
      log('La última noticia ya está publicada en Facebook e Instagram. Usá --force para repetir.');
      return;
    }
    await publishNews(latest, state);
    return;
  }

  if (MODE === 'news') {
    if (!newsDue(state)) {
      log('Noticias en pausa para no saturar. Próximo envío cuando pase el intervalo mínimo.');
      return;
    }
    const item = selectNews(state, { ignoreState: FORCE });
    if (!item) {
      log('No hay noticias nuevas para publicar.');
      return;
    }
    await publishNews(item, state);
    return;
  }

  if (MODE === 'product') {
    if (!productDue(state)) {
      log('Todavía no corresponde publicar producto (intervalo de 44 h).');
      return;
    }
    await publishProduct(selectProduct(state), state);
    return;
  }

  if (productDue(state)) {
    await publishProduct(selectProduct(state), state);
    return;
  }

  if (!newsDue(state)) {
    log('Sin producto pendiente y noticias en pausa para no saturar.');
    return;
  }

  const item = selectNews(state);
  if (!item) {
    log('No hay noticias nuevas ni producto pendiente.');
    return;
  }
  await publishNews(item, state);
}

main().catch((error) => {
  console.error('[social] ERROR:', error.message);
  process.exitCode = 1;
});
