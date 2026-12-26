#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
CONVERTIR LOGO - PROYECTO SOCIAL
Convierte los píxeles blancos del logo de From Patagonia a transparente.
Guarda el resultado en proyecto social/INSUMOS/logo.png y logo-transparente.png
(sobrescribiendo los que ya existan).
"""

import os
from pathlib import Path

# Ruta exacta del logo original en images (NO se mueve de ahí)
IMAGES_DIR = r"C:\Users\Usuario\Desktop\Guillermo\【entity-patagonia¦canonical_name=PATAGONIA】-seafood-main\【entity-patagonia¦canonical_name=PATAGONIA】-seafood-main\images"

# Nombres posibles del logo
LOGO_NOMBRES = ["logo.png", "logo.jpg", "logo.jpeg"]

# Rutas de salida dentro de proyecto social/INSUMOS (sobrescribiendo)
SCRIPT_DIR = Path(__file__).resolve().parent          # .../proyecto social/ROBOT
PROYECTO_SOCIAL_DIR = SCRIPT_DIR.parent               # .../proyecto social
INSUMOS_DIR = PROYECTO_SOCIAL_DIR / "INSUMOS"
SALIDA_LOGO = INSUMOS_DIR / "logo.png"
SALIDA_TRANSPARENTE = INSUMOS_DIR / "logo-transparente.png"


def buscar_logo():
    """Busca el logo en la carpeta images. Devuelve la ruta o None."""
    for nombre in LOGO_NOMBRES:
        ruta = Path(IMAGES_DIR) / nombre
        if ruta.is_file():
            return ruta
    return None


def convertir_blanco_a_transparente(ruta_entrada, ruta_salida):
    """Abre el logo, convierte blanco (o casi blanco) a transparente y guarda como PNG."""
    from PIL import Image

    imagen = Image.open(ruta_entrada).convert("RGBA")
    datos = imagen.getdata()

    nuevos_datos = []
    for pixel in datos:
        r, g, b, a = pixel
        # Blanco puro (o casi blanco) -> transparente
        if r > 245 and g > 245 and b > 245:
            nuevos_datos.append((255, 255, 255, 0))
        else:
            nuevos_datos.append(pixel)

    imagen.putdata(nuevos_datos)
    imagen.save(ruta_salida, "PNG")


def main():
    logo_encontrado = buscar_logo()

    if logo_encontrado is None:
        print("No encontre el logo en images")
        return

    # Asegurar que existe la carpeta de salida
    INSUMOS_DIR.mkdir(parents=True, exist_ok=True)

    # Convertir y guardar en ambos archivos (sobrescribiendo)
    convertir_blanco_a_transparente(logo_encontrado, SALIDA_LOGO)
    convertir_blanco_a_transparente(logo_encontrado, SALIDA_TRANSPARENTE)

    print(f"Logo convertido desde: {logo_encontrado}")
    print(f"Guardado en: {SALIDA_LOGO}")
    print(f"Guardado en: {SALIDA_TRANSPARENTE}")


if __name__ == "__main__":
    main()