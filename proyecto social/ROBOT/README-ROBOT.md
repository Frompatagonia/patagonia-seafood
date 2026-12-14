# 🤖 PROYECTO SOCIAL — Robot de recetas (From Patagonia Seafood)

Robot que publica recetas en **Instagram y Facebook** para vender nuestros productos (gambas, langostinos, calamar, merluza, corvina, mejillones). Protagonista fija: **Lupe**.

---

## 📋 Estado actual

**Versión gratis (ya lista para arrancar):**
- Foto: IA (DALL-E 3)
- Voz: IA (OpenAI TTS)
- Video: FFmpeg → 15 segundos, **sin sincronización labial**
- Aprobación: borrador por WhatsApp (tú respondés SI / NO)

**Upgrade futuro:** D-ID (~USD 6/mes) para que Lupe "hable" con labios sincronizados. El código ya está separado por módulos para cambiarlo fácilmente.

---

## 🗂️ Estructura de archivos

```
proyecto social/
├── INSUMOS/
│   └── lupe-referencia.jpg   <-- FOTO DE REFERENCIA (vos la guardás acá)
├── ROBOT/
│   ├── config-lupe.json      <-- Identidad de Lupe (fisonomía, voz, frases fijas)
│   ├── package.json          <-- Dependencias del robot
│   ├── robot-recetas.js      <-- Orquestador principal
│   ├── README-ROBOT.md       <-- este archivo
│   ├── social-state.json     <-- Rastrea qué se publicó (no repetir)
│   ├── lib/
│   │   ├── openai.js         <-- GPT (guión), DALL-E 3 (foto), TTS (voz)
│   │   ├── ffmpeg.js         <-- Arma video 15s (imagen + voz + logo)
│   │   └── whatsapp.js       <-- Envía borrador y espera tu SI/NO
│   └── salida/               <-- Videos y audios generados (se crea solo)
```

---

## 1. Lo que necesitás hacer antes de correrlo

### A) Foto de referencia de Lupe (imprescindible)
Guardá la foto de Lupe en:
```
proyecto social/INSUMOS/lupe-referencia.jpg
```
Esta foto es solo **referencial para mantener la fisonomía de ella**. Las cosas de cocina y la ropa de Lupe pueden variar, pero la fisonomía, la voz y la forma de hablar se mantienen siempre igual. Ella puede moverse.

### B) API key de OpenAI
Confirmá que tenés `OPENAI_API_KEY` activa (cubre DALL-E 3 y TTS).

### C) FFmpeg instalado
El robot necesita `ffmpeg` y `ffprobe` disponibles en el sistema donde corre (GitHub Actions / servidor / tu PC).

### D) WhatsApp Business (para la aprobación)
El robot manda el borrador a **+5492236885095**. Necesitás:
- `WHATSAPP_TOKEN` (WhatsApp Business Cloud API)
- `WHATSAPP_PHONE_NUMBER_ID` (ID de tu número de negocio)
- Un webhook de WhatsApp para recibir tu respuesta SI/NO

### E) Tokens de IG / FB (para publicar)
- `FACEBOOK_ACCESS_TOKEN`
- `INSTAGRAM_ACCESS_TOKEN`

> Ninguna clave se escribe en el código. Todas van en **GitHub Secrets** o variables de entorno.

---

## 2. Instalación

Dentro de `proyecto social/ROBOT/`:

```bash
npm install
```

---

## 3. Variables de entorno (`.env`)

Creá un archivo `.env` en `proyecto social/ROBOT/`:

```env
OPENAI_API_KEY=sk-...
WHATSAPP_TOKEN=...
WHATSAPP_PHONE_NUMBER_ID=...
WHATSAPP_NUMERO_DESTINO=+5492236885095
FACEBOOK_ACCESS_TOKEN=...
INSTAGRAM_ACCESS_TOKEN=...
FFMPEG_PATH=ffmpeg
```

Cargalas antes de correr:
```bash
export $(grep -v '^#' .env | xargs)
```

---

## 4. Cómo correr el robot

Generar una receta nueva y enviar borrador por WhatsApp:

```bash
npm start
# o con una receta específica:
npm run receta:gambas
npm run receta:langostinos
npm run receta:pasta
```

**Qué hace paso a paso:**
1. Elegí una receta nueva (no repetida) con productos de From Patagonia.
2. Generó el guión de Lupe (GPT): estructura fija, sin CHE, frases fijas, cierre fijo.
3. Generó la foto de Lupe cocinando (DALL-E 3). Utensilio y producto varían según la receta (sartén, langostinos, pastas con pescado, etc.).
4. Generó la voz de Lupe (TTS): femenina argentina, cálida, sensual, pícara.
5. Armó el video de 15s (FFmpeg): imagen + voz + logo From Patagonia.
6. Mandó el borrador por WhatsApp a tu número.
7. Espera tu respuesta:
   - **SI** → publica ahora en Instagram y Facebook (Reel + Historia, Destacadas "Recetas").
   - **NO** → no publica, la saltea, no la vuelve a mandar.
   - **Sin respuesta** → NO publica, espera SI. Nunca publica solo.

---

## 5. Forzar tu respuesta de prueba (sin WhatsApp real)

Si querés probar el flujo sin esperar el WhatsApp:

```bash
# Simular que respondés SI
npm run wa:respuesta:si

# Simular que respondés NO
npm run wa:respuesta:no
```

Esto escribe el archivo `estado-whatsapp.json` que el robot lee al esperar la aprobación.

---

## 6. Reglas de Lupe (no cambiar sin acordar)

- Siempre es la misma chica (Lupe), 30-32 años, morena, pelo largo marrón suelto, sin pañuelo.
- Voz: femenina argentina, cálida, sensual, sexy, más pícara, doble sentido, **sin CHE**, sin ordinaria.
- Frases fijas: Mirá esto, mirá que pinturita, despacito, bien calentito, bien jugoso, se te hace agua la boca, te deja con ganas de más, de mucho más.
- Cierre fijo: "Probalas, son de From Patagonia Seafood."
- En el video, Lupe prueba vino argentino y come una gamba/langostino con la mano.
- Siempre productos de From Patagonia (nunca de otros).
- 1 solo video por receta (15s). Descripción en varios idiomas abajo.

---

## 7. Pasar a D-ID (lábios sincronizados) — opcional, futuro

Cuando quieras el upgrade (~USD 6/mes):
1. Creá cuenta en D-ID y conseguí tu API key.
2. Sustituí el paso "armar video" en `robot-recetas.js` por la API de D-ID (talks), pasando la foto de Lupe + el audio de TTS.
3. El resto (guión, voz, WhatsApp, publicación) se queda igual.

---

## 8. Notas importantes

- El robot vive en la nube (GitHub), no necesita tu PC prendida.
- No se guarda nada en Google Drive. Todo lee de la página web / assets.
- Lo que se publica queda en Instagram y Facebook. Acá solo queda un renglón en `social-state.json` para no repetir.
- Si respondés NO, queda guardado como "no publicada" y no se vuelve a mandar.

---

¿Listo para arrancar? Guardá la foto de Lupe en `proyecto social/INSUMOS/lupe-referencia.jpg`, agregá tus claves en `.env` y corré `npm start`.
