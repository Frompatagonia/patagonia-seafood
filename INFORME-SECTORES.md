# INFORME POR SECTORES — proyecto social / ROBOT

Fecha: 2026-12-26 (actualizado 20:15 UTC) · Rama: `recuperado-proyecto-social`
No se publicó nada en Instagram/Facebook. No se envió ningún WhatsApp.

---

## SECTOR 1 — BUSCADORES VIRALES (WEB ABIERTO, SIN META) — OK

**Qué se hizo (reemplazo completo del buscador de Instagram):**
- `proyecto social/ROBOT/lib/buscador-web.js` (NUEVO): busca en internet abierto con **Google News RSS** y **Bing News RSS** (fallback), sin API de Instagram y sin App Review de Meta.
  - 12 términos generales (recetas/pescados/tendencias).
  - 10 ciudades con sus términos ya definidos (39 consultas).
  - Hasta 8 resultados por consulta; 250 ms entre consultas.
- `proyecto social/ROBOT/buscar-virales.js` (REESCRITO): usa `buscador-web.js` y guarda el mismo JSON de siempre.
- Los módulos viejos de Instagram (`lib/buscador-virales-48h.js`, `lib/buscador-reels-virales.js`) siguen en la carpeta pero **YA NO SE USAN**.

**Commit:** `e5c49c8f73a9139da329447d1176a328527c67f2`
https://github.com/Frompatagonia/patagonia-seafood/commit/e5c49c8f73a9139da329447d1176a328527c67f2

**Corrida:** run #5 · `success`
https://github.com/Frompatagonia/patagonia-seafood/actions/runs/52001847952

**Resultados reales (de `log-buscadores.txt` + JSONs):**
- Tendencias generales (12 consultas): **90 resultados** — por término: 8,8,8,8,8,8,8,8,8,8,7,3 · 0 errores.
- Ciudad y pescado (39 consultas, 10 ciudades): **262 resultados**, **10/10 ciudades con resultados**, 0 errores.
- **TOTAL: 352 resultados.**

**Archivos generados en la rama:**
- `proyecto social/ROBOT/resultado-buscadores.json` (resumen)
- `proyecto social/ROBOT/reels-virales-web-48h-2026-12-26.json` (detalle de los 90)
- `proyecto social/ROBOT/reels-virales-web-ciudad-pescado-2026-12-26.json` (detalle de los 262, por ciudad)
- `proyecto social/ROBOT/log-buscadores.txt` (`48h web OK. Resultados: 90 consultas: 12` / `Ciudad/pescado web OK. Resultados: 262 ciudades con resultados: 10` / `exit=0`)

**Estado:** **OK** — ya no depende de Meta. (No hizo falta App Review.)

---

## SECTOR 3 — SECRETARIA (ZOHO) — DIAGNOSTICADO

**Qué se hizo:** `lib/zoho.js` ahora informa HTTP status + campo `error` de Zoho + cuerpo completo de la respuesta, con `client_id` / `client_secret` / `refresh_token` enmascarados a `***` (no se filtran claves).

**Commit:** `d9dcb0c8b448b2e7156b5d655af358e61bd6d585`
https://github.com/Frompatagonia/patagonia-seafood/commit/d9dcb0c8b448b2e7156b5d655af358e61bd6d585

**Corrida:** run #2 · `failure`
https://github.com/Frompatagonia/patagonia-seafood/actions/runs/52002157004

**Error textual exacto (`resultado-secretaria.json`):**
```
Zoho token rechazado · HTTP 200 · error=invalid_code · respuesta={"error":"invalid_code"}
```

**Lectura del error (sin inventar):** Zoho respondió **HTTP 200** con `{"error":"invalid_code"}` al canjear `grant_type=refresh_token` contra `https://accounts.zoho.com/oauth/v2/token`. Es decir: **el `ZOHO_REFRESH_TOKEN` no es válido** para el `ZOHO_CLIENT_ID` / `ZOHO_CLIENT_SECRET` actuales (revocado, vencido, ya usado, o emitido para otro client / otro datacenter).

**Qué credencial regenerar:** **`ZOHO_REFRESH_TOKEN`** (única), y verificar que corresponda al mismo par `ZOHO_CLIENT_ID` + `ZOHO_CLIENT_SECRET` que está en GitHub Secrets.

**Con qué scope (para la Secretaria):** `ZohoMail.messages.ALL` (o como mínimo `ZohoMail.messages.READ` + `ZohoMail.accounts.READ`).
Generarlo en Zoho API Console con `access_type=offline` (y `prompt=consent`) desde el client actual.

**Chequeo extra:** el código pide el token a `accounts.zoho.com`. Si la cuenta Zoho está en otro datacenter (`accounts.zoho.eu` / `.in` / `.com.au`), el token no valida → hay que generarlo/pedirlo en ese dominio.

**Estado:** **PENDIENTE MÍO (vos)** — regenerar `ZOHO_REFRESH_TOKEN` con el scope indicado.

---

## SECTOR 2 — LUPE / RECETAS (modo borrador) — PENDIENTE MÍO

Sigue igual que la corrida anterior: `429 insufficient_quota` — “You have no credits remaining…” (OpenAI sin saldo).
- Corrida: https://github.com/Frompatagonia/patagonia-seafood/actions/runs/52000243182 (`failure`)
- El `import` de `publicarInstagramFacebook` ya está en `robot-recetas.js`.
- **Falta:** cargar crédito en OpenAI.

---

## SECTOR 4 — WEBHOOK WHATSAPP — PENDIENTE MÍO

Sin cambios: faltan `WHATSAPP_VERIFY_TOKEN` y `WHATSAPP_APP_SECRET`, `wrangler deploy` y cargar la URL en Meta.

---

## RESUMEN

| Sector | Corrida | Resultado | Estado |
|---|---|---|---|
| 1 Buscadores (web abierto) | `52001847952` (#5, success) | **90 + 262 = 352 resultados**, 0 errores, 10/10 ciudades | **OK** |
| 2 Lupe borrador | `52000243182` | `429 insufficient_quota` (OpenAI sin crédito) | PENDIENTE MÍO |
| 3 Secretaria | `52002157004` (#2) | `HTTP 200 · error=invalid_code · {"error":"invalid_code"}` | PENDIENTE MÍO (regenerar `ZOHO_REFRESH_TOKEN`, scope `ZohoMail.messages.ALL`) |
| 4 Webhook | no disparado | — | PENDIENTE MÍO |

### No se tocó / no se hizo
- No se publicó nada en IG/FB ni se mandó ningún WhatsApp.
- `main`: solo los 4 `.yml` de workflows manuales (+2 commits de captura de log y fix de export duplicado, ya informados).
- `robot-social-v2`, PR #3 y `data/social-state.json` intactos.
