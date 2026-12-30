"""Plano local y utilidades que comparten las herramientas. Metros: x este, y NORTE."""
import json
import math

import numpy as np
from PIL import ImageFont

M_LAT = 111_320


def leer(ruta):
    with open(ruta, encoding="utf8") as f:
        return json.load(f)


def escribir(ruta, datos):
    with open(ruta, "w", encoding="utf8", newline="\n") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)


class Plano:
    """El mismo plano equirectangular que `localProjection` en src/shared/utils/geometry.ts."""

    def __init__(self, origen):
        self.lng, self.lat = origen
        self.kx = M_LAT * math.cos(math.radians(self.lat))

    def m(self, c):
        return ((c[0] - self.lng) * self.kx, (c[1] - self.lat) * M_LAT)

    def lnglat(self, p):
        return [round(self.lng + p[0] / self.kx, 7), round(self.lat + p[1] / M_LAT, 7)]


def aplicar(H, puntos):
    p = np.c_[np.asarray(puntos, float).reshape(-1, 2), np.ones(len(np.asarray(puntos).reshape(-1, 2)))]
    q = p @ np.asarray(H, float).T
    return q[:, :2] / q[:, 2:3]


def fuente(px, negrita=False):
    for nombre in (("arialbd.ttf", "DejaVuSans-Bold.ttf") if negrita else ("arial.ttf", "DejaVuSans.ttf")):
        try:
            return ImageFont.truetype(nombre, px)
        except OSError:
            pass
    return ImageFont.load_default()


def rotulo(dibujo, xy, texto, px=15, color="white", ancla="mm"):
    dibujo.text(xy, texto, fill=color, font=fuente(px, True), anchor=ancla, stroke_width=3, stroke_fill="black")
