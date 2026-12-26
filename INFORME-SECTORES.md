# INFORME POR SECTORES — proyecto social / ROBOT

Fecha: 2026-12-26 (actualizado 20:35 UTC) · Rama: `recuperado-proyecto-social`
No se publicó nada en Instagram/Facebook. No se envió ningún WhatsApp.

---

## SECTOR 2 — LUPE / RECETAS SIN OPENAI (TODO GRATIS) — **funcionando salvo WhatsApp y Groq**

**Cambios (reemplazo total de OpenAI en `lib/`):**
- `lib/groq.js` (NUEVO): guion por **Groq API** (`https://api.groq.com/openai/v1/chat/completions`), clave `GROQ_API_KEY`. Prueba `llama-3.3-70b-versatile` y `llama-3.1-8b-instant`.
- `lib/openai.js` (REESCRITO, mismos exports para no tocar `robot-recetas.js`):
  - guion → **Groq**; si falta `GROQ_API_KEY` → **guion de respaldo local** (misma estructura fija).
  - foto → **Pollinations** (`image.pollinations.ai`, sin clave).
  - voz → **Edge TTS** (`node-edge-tts`, sin clave, voz **es-AR-ElenaNeural**); fallback Google Translate TTS.
- `lib/viral-instagram.js` y `lib/buscar-recetas.js`: sus llamadas a OpenAI pasan a **Groq**.
- `package.json`: se agrega `node-edge-tts` y se quita `openai`.
- `lupe-borrador.js`: informa `motor` y `falta` en `resultado-lupe.json`.

**Commits:**
| commit | qué |
|---|---|
| `9b85b90b8919f4e5cc6f7b35d666a47f12c585b2` | feat(lupe): sin OpenAI — Groq + Pollinations + Edge TTS |
| `49566b1f324978c707b996a22c18256865748f54` | fix(lupe): template literals en lupe-borrador.js |
| `abb9456929567f1a41f387fcfd8f49ace2295e21` (main) | ci: pasar `GROQ_API_KEY` y `EDGE_TTS_VOICE` |
| `e317a61fea3e9ab5c276af215acf95e0b6707b02` (main) | ci: instalar ffmpeg en el runner |

**Corridas (orden):**
1. `52004003791` (#2) → **failure** · error exacto: `spawn ffmpeg ENOENT` (el runner no trae ffmpeg; el “Verificar FFmpeg” daba falso OK por el `| head -n 1`). Se agregó `apt-get install -y ffmpeg` + `FFMPEG_PATH`.
2. `52004465161` (#3) → **failure** (solo al final) · https://github.com/Frompatagonia/patagonia-seafood/actions/runs/52004465161

**Resultado real de la corrida #3 (`log-lupe.txt`):**
```
[VIRAL] Falta GROQ_API_KEY. No se pueden generar ganchos virales.
[IA] Sin GROQ_API_KEY: se usa guion de respaldo local.
[LUPE] Guion OK. Fuente: respaldo local (falta GROQ_API_KEY)
[LUPE] Foto OK (Pollinations): 57052 bytes
[LUPE] Voz OK (Edge TTS): 147456 bytes
[LUPE] Video OK: .../gambas-al-ajillo-video.mp4 1349920 bytes
[LUPE] ERROR: Error subiendo media: 401 {"error":{"message":"Authentication Error","code":190,"type":"OAuthException","fbtrace_id":"AHyP8SKPL0K3_SX04tsGm88"}}
```

→ **Guion, foto, voz y video (FFmpeg) funcionan sin OpenAI.** Corta al subir el video a WhatsApp.

**Qué falta (todo PENDIENTE MÍO):**
1. **`GROQ_API_KEY`**: no existe en GitHub Secrets (se revisó la lista de 20 secretos). Sin ella el guion sale del respaldo local; el gancho viral queda vacío.
2. **`WHATSAPP_TOKEN` vencido**: Meta responde 401 Authentication Error (code 190). Hay que regenerar el token de WhatsApp Cloud API.

---

## SECTOR 1 — BUSCADORES VIRALES (WEB ABIERTO, SIN META) — OK

- `lib/buscador-web.js` (Google News RSS + Bing News RSS) + `buscar-virales.js` reescrito. Sin API de Instagram.
- Commit `e5c49c8f73a9139da329447d1176a328527c67f2` · corrida #5 `52001847952` **success**.
- **90 resultados** (12 consultas) + **262 resultados** (39 consultas, 10/10 ciudades) = **352**. 0 errores.

## SECTOR 3 — SECRETARIA (ZOHO) — PENDIENTE MÍO

- Corrida #2 `52002157004` · error exacto: `Zoho token rechazado · HTTP 200 · error=invalid_code · respuesta={"error":"invalid_code"}`.
- Regenerar `ZOHO_REFRESH_TOKEN` con scope `ZohoMail.messages.ALL` (mínimo `ZohoMail.messages.READ` + `ZohoMail.accounts.READ`), mismo client_id/secret, `access_type=offline`.

## SECTOR 4 — WEBHOOK WHATSAPP — PENDIENTE MÍO

Faltan `WHATSAPP_VERIFY_TOKEN` y `WHATSAPP_APP_SECRET`, `wrangler deploy` y cargar la URL en Meta.

---

## RESUMEN

| Sector | Estado | Detalle |
|---|---|---|
| 1 Buscadores (web) | **OK** | 352 resultados, sin Meta |
| 2 Lupe sin OpenAI | **casi OK** | guion (respaldo) + foto + voz + video OK; falta `GROQ_API_KEY` y regenerar `WHATSAPP_TOKEN` (401 code 190) |
| 3 Secretaria Zoho | PENDIENTE MÍO | `invalid_code` → regenerar `ZOHO_REFRESH_TOKEN` |
| 4 Webhook | PENDIENTE MÍO | secrets + Cloudflare |

### No se tocó / no se hizo
- No se publicó en IG/FB; no se envió ningún WhatsApp.
- `main`: solo los 4 workflows manuales + los commits de captura de logs, fix de export duplicado, `GROQ_API_KEY` y ffmpeg (todos informados).
- `robot-social-v2`, PR #3 y `data/social-state.json` intactos.
