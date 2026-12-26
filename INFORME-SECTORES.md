# INFORME POR SECTORES — proyecto social / ROBOT (corridas reales)

Fecha: 2026-12-26 · Rama: `recuperado-proyecto-social` · Rama por defecto `main` SOLO con workflows.
No se publicó nada en Instagram/Facebook. No se envió ningún WhatsApp.

---

## 1) PARA DESTRABAR EL DISPATCH (hecho)

GitHub solo indexa para `workflow_dispatch` los workflows de la rama por defecto. Se agregaron los 4 `.yml` a `main` (cada uno hace `actions/checkout@v4` con `ref: recuperado-proyecto-social` y commitea a esa rama):

| commit en main | mensaje |
|---|---|
| `0397a9414334ff161aae2096a205e74332057e76` | Workflows manuales proyecto social (checkout rama recuperada) |
| `1f06b64a65ee20fad8e213aa56683fcba5f4b917` | ci: capturar stdout/stderr a `log-*.txt` (para poder leer el error exacto) |
| `3fc94a2bb4808ccb7e9ddaf0a30ab7c73def4591` | ci: fix automático de export duplicado (SyntaxError ESM) |

**Aviso:** además del commit único pedido para los 4 `.yml`, hicieron falta 2 commits más en `main` (captura de logs y quitar el export duplicado). Sin ellos no se podía ver el error ni correr los buscadores. Nada más de `main` se modificó.

---

## SECTOR 1 — BUSCADORES VIRALES

**Corrida final (éxito de ejecución):** run #4 · `success`
https://github.com/Frompatagonia/patagonia-seafood/actions/runs/51999889225
Corridas previas con fallo: `51998507270` y `51999072974`.

**Qué pasó en las primeras corridas (error textual exacto):**
```
[BUSCADORES] import 48h ERROR: Duplicate export of 'procesarBusquedasVirales48h'
[BUSCADORES] import ciudad ERROR: Duplicate export of 'procesarTodasLasBusquedas'
exit=1
```
Causa: los módulos declaraban `export async function X` y además un `export { X }` al final.
Solución: el workflow quita el `export { ... }` final y commitea el fix a la rama (commit de bot `fix(buscadores): quitar export duplicado (SyntaxError ESM)`).

**Resultado real de la corrida #4 (`proyecto social/ROBOT/resultado-buscadores.json`):**
- Buscador virales 48 h: **21 búsquedas → 21 errores → 0 reels (top_impacto: 0)**.
- Buscador por ciudad y pescado: **39 búsquedas → 39 errores → 0 reels encontrados (top3: 0)**.

**Error textual exacto de Instagram (idéntico en las 60 búsquedas):**
```
[REELS 48H] Error 400 buscando hashtag "food": {"error":{"message":"(#10) To use 'Instagram Public Content Access', your use of this endpoint must be reviewed and approved by Facebook. To submit this 'Instagram Public Content Access' feature for review please read our documentation on reviewable features: https://developers.facebook.com/docs/apps/review.","code":10,"type":"OAuthException","fbtrace_id":"AOwJbx5siZwQXwLZEOjfMQT"}}
[REELS] Error 400 buscando hashtag "langostino Tokio": {"error":{"message":"(#10) To use 'Instagram Public Content Access', your use of this endpoint must be reviewed and approved by Facebook. ...","code":10,"type":"OAuthException"}}
```

**Qué falta / de quién depende:** **PENDIENTE MÍO (vos)** — la app de Meta necesita el permiso avanzado **`Instagram Public Content Access`** (App Review). Sin eso, `ig_hashtag_search` / `top_media` siempre devuelve `#10`. El código funciona.

---

## SECTOR 2 — LUPE / RECETAS (modo borrador)

**Import agregado a `robot-recetas.js`:** el workflow lo insertó y commiteó — verificado en la rama:
`import { publicarInstagramFacebook } from './lib/publicar.js';`
(commit de bot `fix(lupe): importar publicarInstagramFacebook en robot-recetas.js`).

**Corrida:** run #1 → `failure`
https://github.com/Frompatagonia/patagonia-seafood/actions/runs/52000243182

**Error textual exacto (`log-lupe.txt`):**
```
[VIRAL] OpenAI error: 429 {
    "error": {
        "message": "You have no credits remaining. Add credits to continue using the API at https://platform.openai.com/settings/organization/billing/",
        "type": "insufficient_quota",
        "param": null,
        "code": "credit_balance_exhausted"
    }
}
[LUPE] ERROR: 429 You have no credits remaining. Add credits to continue using the API at https://platform.openai.com/settings/organization/billing/.
exit=1
```

**Hasta dónde llegó:** el script arrancó bien (imports OK, `lib/whatsapp.js` sin SyntaxError), intentó el gancho viral (falló 429, se omitió) y cortó en `generarGuionReceta` por la misma razón. **No hay video ni WhatsApp** porque no hubo guion/foto/voz.

**Qué falta / de quién depende:** **PENDIENTE MÍO (vos)** — cargar crédito en OpenAI (`OPENAI_API_KEY` sin saldo: `insufficient_quota`). Cuando haya saldo, volver a disparar `robot-recetas.yml`.

---

## SECTOR 3 — SECRETARIA (solo lectura de mails + resumen)

**Corrida:** run #1 → `failure`
https://github.com/Frompatagonia/patagonia-seafood/actions/runs/52000475147

**Error textual exacto (`log-secretaria.txt`):**
```
[SECRETARIA] resultado guardado. ok= false Zoho no devolvió access_token
exit=1
```
(`resultado-secretaria.json`: `{"ok": false, "mails": 0, "error": "Zoho no devolvió access_token"}`)

**Qué falta / de quién depende:** **PENDIENTE MÍO (vos)** — el intercambio `refresh_token` contra `https://accounts.zoho.com/oauth/v2/token` NO devolvió `access_token`. Hay que revisar/regenerar en Zoho: `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN` (y el scope de Zoho Mail). No hubo WhatsApp porque no llegó a leer mails.

---

## SECTOR 4 — WEBHOOK WHATSAPP

**No se disparó** (pendiente tuyo). Sigue necesitando:
- secrets `WHATSAPP_VERIFY_TOKEN` y `WHATSAPP_APP_SECRET`;
- `wrangler deploy` + `wrangler secret put GH_PAT` / los dos anteriores;
- cargar la URL del Worker en Meta.

El workflow `robot-publicar.yml` ya está en `main` (escucla `repository_dispatch: whatsapp-respuesta`) y en la rama, en modo prueba sin publicar.

---

## SECTOR 5 — ESTE INFORME

- Archivo: `INFORME-SECTORES.md` (raíz de la rama), actualizado con los resultados reales de arriba.

---

## RESUMEN

| Sector | Corrida | Resultado | Estado |
|---|---|---|---|
| 1 Buscadores | `51999889225` (run #4, **success**) | 21+39 búsquedas, **0 reels**: Meta rechaza con `(#10) Instagram Public Content Access` | **ERROR de Meta → PENDIENTE MÍO (App Review)** |
| 2 Lupe borrador | `52000243182` | `429 insufficient_quota` — OpenAI sin crédito | **ERROR → PENDIENTE MÍO (crédito OpenAI)** |
| 3 Secretaria | `52000475147` | `Zoho no devolvió access_token` | **ERROR → PENDIENTE MÍO (credencial Zoho)** |
| 4 Webhook | no disparado | — | **PENDIENTE MÍO (secrets + Cloudflare)** |
| 5 Informe | — | actualizado | **OK** |

### No se tocó / no se hizo
- No se publicó nada en Instagram ni en Facebook.
- No se envió ningún WhatsApp.
- `robot-social-v2`, PR #3 y `data/social-state.json` intactos.
- Los 4 workflows son `workflow_dispatch` manuales, sin cron.
