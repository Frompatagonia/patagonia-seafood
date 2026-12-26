# INFORME POR SECTORES — proyecto social / ROBOT

Fecha: 2026-12-26 · Rama: `recuperado-proyecto-social` · **`main` NO se tocó**
No se publicó nada en Instagram/Facebook. No se envió ningún WhatsApp (no hubo corridas).

---

## BLOQUEO COMÚN A TODOS LOS SECTORES (por esto no hay links de corridas)

GitHub **solo indexa para `workflow_dispatch` los workflows que existen en la rama por defecto (`main`)**.
Como los 4 workflows nuevos viven únicamente en `recuperado-proyecto-social` y no se puede tocar `main`,
la API responde 404 al intentar dispararlos.

Error textual exacto (idéntico en los 3 intentos):

```
Workflow 'buscadores.yml' not found in repository 'Frompatagonia/patagonia-seafood', or you don't have access.
  (HTTP 404)
Workflow 'robot-recetas.yml' not found in repository 'Frompatagonia/patagonia-seafood', or you don't have access.
  (HTTP 404)
```

Verificado además:
- `GET /repos/.../actions/workflows` devuelve SOLO 5 workflows, todos de `main` (noticias, precios, social, test-nube, pages).
- `GET /repos/.../actions/workflows/buscadores.yml?ref=recuperado-proyecto-social` -> 404.
- `repository_dispatch` (Sector 4) tiene la misma limitación: el workflow receptor debe estar en la rama por defecto.

**Quién lo destraba: vos (PENDIENTE MÍO).** Opciones:
1. Autorizar que los 4 `.yml` se agreguen también a `main` (son `workflow_dispatch` manuales: no cambian nada por sí solos).
2. Mergear la rama.
3. Probar desde la UI: Actions -> el workflow -> "Run workflow" -> elegir rama `recuperado-proyecto-social` (puede no aparecer: depende de si la UI lista workflows de la rama).

---

## SECTOR 1 — BUSCADORES VIRALES

**Qué hice**
- `proyecto social/ROBOT/buscar-virales.js` (entrypoint nuevo): ejecuta `procesarBusquedasVirales48h()` y `procesarTodasLasBusquedas()` (buscador por ciudad/pescado) en try/catch INDEPENDIENTES: si uno falla, el otro sigue. Escribe `proyecto social/ROBOT/resultado-buscadores.json` con conteos y error textual de cada uno.
- `.github/workflows/buscadores.yml`: SOLO `workflow_dispatch` (sin cron), Node 20, `npm install` en `proyecto social/ROBOT`, `contents: write`, commit del JSON de resultados. Env: `INSTAGRAM_ACCESS_TOKEN = secrets.INSTAGRAM_TOKEN`, `INSTAGRAM_USER_ID = '17841422750623274'`.

**Commit:** `fa03c6f2ac9ac4da304738a506f4829ef95fd32c`
https://github.com/Frompatagonia/patagonia-seafood/commit/fa03c6f2ac9ac4da304738a506f4829ef95fd32c

**Corrida de prueba:** NO SE PUDO DISPARAR (404 del bloqueo común).

**Resultado:** código OK / ejecución **PENDIENTE MÍO** (destrabar el dispatch).
**Cuántos reels encontró cada buscador:** sin dato: no hubo corrida.

**Falta / de quién depende**
- Destrabar dispatch (PENDIENTE MÍO).
- Si Instagram rechaza (token/permisos `instagram_basic` + `instagram_manage_insights`), el error exacto queda en `resultado-buscadores.json` y en el log.

---

## SECTOR 2 — LUPE / RECETAS

**Qué hice**
- `lib/whatsapp.js`: **corregido el SyntaxError** (`await` dentro de `guardarRespuestaWhatsApp` sincrónica -> ahora async + `writeFileSync` importado). Además el upload de media pasó a `Blob` (Node 20 / undici no acepta ReadStream en FormData).
- `lib/publicar.js` (NUEVO): implementa `publicarInstagramFacebook({ videoUrl, descripcion, link })` reutilizando la lógica Graph API del publicador actual (`scripts/social-publish.cjs`): mismo `graph()`, Facebook `/{PAGE_ID}/feed`, Instagram contenedor REELS + `status_code` + `media_publish`. **Sin duplicar tokens**: lee `FACEBOOK_ACCESS_TOKEN` / `INSTAGRAM_ACCESS_TOKEN` (los mapea el workflow).
- `lib/estado-whatsapp.js`: la rama estaba hardcodeada en `main` -> ahora `GH_BRANCH` (default `recuperado-proyecto-social`).
- `lupe-borrador.js` (NUEVO entrypoint, modo BORRADOR): gancho viral -> guion (GPT) -> foto (DALL-E 3) -> voz (TTS) -> video 15s (FFmpeg) -> borrador por WhatsApp al número de aprobación. **NO publica.** Escribe `resultado-lupe.json`.
- `proyecto social/ROBOT/.gitignore` (salida/, audios/, borradores/, node_modules/).
- `.github/workflows/robot-recetas.yml`: manual, sin cron, Node 20, `npm install`, `contents: write`, valida FFmpeg. Env incluye `FACEBOOK_ACCESS_TOKEN: secrets.FACEBOOK_PAGE_ACCESS_TOKEN` e `INSTAGRAM_ACCESS_TOKEN: secrets.INSTAGRAM_TOKEN` (sin renombrar secrets).

**Commit:** `e3e8ad16139b34c7df874ed4b0b11c883eddc24b`
https://github.com/Frompatagonia/patagonia-seafood/commit/e3e8ad16139b34c7df874ed4b0b11c883eddc24b

**Corrida de prueba (modo borrador):** NO SE PUDO DISPARAR (404 del bloqueo común).

**Resultado:** código OK / ejecución **PENDIENTE MÍO**.

**Falta / de quién depende**
- Destrabar dispatch (PENDIENTE MÍO).
- Al correr: el borrador se envía SOLO a +5492236885095. Si WhatsApp Cloud API rechaza (p.ej. ventana de 24 h / número no verificado), el error exacto va a `resultado-lupe.json`.
- Para PUBLICAR de verdad falta una **URL pública del mp4** (Instagram no acepta archivo local): decisión tuya cómo se hospeda. `lib/publicar.js` ya lo exige y avisa.
- `robot-recetas.js` (orquestador original) no se tocó; sigue llamando a `publicarInstagramFacebook` sin importarlo. El flujo de prueba usa `lupe-borrador.js`. Si se quiere publicar desde el original, hay que importar `./lib/publicar.js` en él (queda PENDIENTE MÍO/autorizar).

---

## SECTOR 3 — SECRETARIA

**Qué hice**
- `lib/mail.js`: **corregido el SyntaxError** (`Authorization: ZOHO-oauthtoken ${token}` sin backtick -> `` `Zoho-oauthtoken ${token}` ``).
- `robot-secretaria-practica.js`: corregidas las firmas (`enviarAudioWhatsApp({audioRuta, numeroDestino})`, `enviarTextoWhatsApp({texto, numeroDestino})`, `generarAudioTexto(texto, destino)`, `escribirEstado(respuesta, recetaId)`, `esperarRespuestaAprobacion({timeoutHoras})`).
- `secretaria-resumen.js` (NUEVO entrypoint de prueba, SOLO LECTURA): lee mails entrantes de Zoho y manda el resumen por WhatsApp al número de aprobación. **NO responde ningún mail.** Escribe `resultado-secretaria.json`.
- `.github/workflows/secretaria.yml`: manual, sin cron, Node 20, `npm install`, `contents: write`, env de Zoho + WhatsApp.

**Commit:** `06bc30169b3d785a2d84ac5e37b4a1886a1080cb`
https://github.com/Frompatagonia/patagonia-seafood/commit/06bc30169b3d785a2d84ac5e37b4a1886a1080cb

**Corrida de prueba:** NO SE PUDO DISPARAR (404 del bloqueo común).

**Resultado:** código OK / ejecución **PENDIENTE MÍO**.

**Falta / de quién depende**
- Destrabar dispatch (PENDIENTE MÍO).
- Zoho: si el refresh token/scope no alcanza, el error exacto queda en `resultado-secretaria.json`.

---

## SECTOR 4 — WEBHOOK WHATSAPP

**Qué hice**
- `wrangler.toml` (raíz): `main = "proyecto social/ROBOT/webhook-whatsapp.js"`, `compatibility_flags = ["nodejs_compat"]` (resuelve `Buffer`), vars `GITHUB_REPO` y `GH_BRANCH = recuperado-proyecto-social`.
- `webhook-whatsapp.js`: path codificado **segmento por segmento** (antes `encodeURIComponent(path)` convertía las `/` en `%2F` y rompía la ruta), escritura apuntando a `env.GH_BRANCH` (default `recuperado-proyecto-social`), GET con `?ref=` de la rama correcta.
- `.github/workflows/robot-publicar.yml`: escucha `repository_dispatch: types: [whatsapp-respuesta]` + `workflow_dispatch`, **modo prueba**: imprime la respuesta, lee `estado-whatsapp.json` y NO publica nada.

**Commit:** `5d72b35a005002fddf7c363113c619a796411691`
https://github.com/Frompatagonia/patagonia-seafood/commit/5d72b35a005002fddf7c363113c619a796411691

**Corrida de prueba:** NO SE PUDO DISPARAR (404 del bloqueo común). Además `repository_dispatch` **no se puede emitir** mientras el workflow no esté en `main`.

**Resultado:** código OK / deploy y corrida **PENDIENTE MÍO**.

**Falta / de quién depende (PENDIENTE MÍO)**
- **Secrets que faltan en el repo** (no los puedo crear: la API exige cifrarlos con la clave pública + libsodium y yo no puedo cifrar valores secretos):
  - `WHATSAPP_VERIFY_TOKEN` (lo inventás vos; el mismo valor va en Meta y en el Worker).
  - `WHATSAPP_APP_SECRET` (App Secret de la app de Meta).
- Deploy del Worker: `wrangler deploy` + `wrangler secret put GH_PAT` / `WHATSAPP_VERIFY_TOKEN` / `WHATSAPP_APP_SECRET` (no hay deploy automático).
- Cargar la URL del Worker en Meta (webhook + verify token).
- Pasar `robot-publicar.yml` a `main` para que el `repository_dispatch` lo dispare.

---

## SECTOR 5 — ESTE INFORME

- Archivo: `INFORME-SECTORES.md` (raíz de la rama `recuperado-proyecto-social`).
- Commit: el de este archivo (ver historial de la rama; es el último de `recuperado-proyecto-social`).

---

## RESUMEN

| Sector | Código | Commit | Corrida de prueba | Estado |
|---|---|---|---|---|
| 1 Buscadores | OK | `fa03c6f` | NO disparada (404) | **PENDIENTE MÍO** |
| 2 Lupe / Recetas | OK | `e3e8ad1` | NO disparada (404) | **PENDIENTE MÍO** |
| 3 Secretaria | OK | `06bc301` | NO disparada (404) | **PENDIENTE MÍO** |
| 4 Webhook | OK | `5d72b35` | NO disparada (404) | **PENDIENTE MÍO** |
| 5 Informe | OK | este commit | — | **OK** |

### Pendientes MÍOS (para destrabar TODO con una sola decision)
1. Decidir cómo habilitar los `workflow_dispatch`: agregar los 4 `.yml` a `main` (son manuales) o mergear la rama.
2. Crear `WHATSAPP_VERIFY_TOKEN` y `WHATSAPP_APP_SECRET` en GitHub Secrets.
3. Deploy del Worker en Cloudflare + cargarle sus secrets.
4. Definir URL pública del video si se quiere publicar en Instagram (IG no acepta archivo local).

### No se tocó
- `main` (sigue en `9a580c99db3d5b24e6b1b41553ded4733e215bed`).
- `robot-social-v2`, PR #3, ramas viejas.
- `data/social-state.json`.
- No se publicó en Instagram/Facebook. No se mandó ningún WhatsApp.
