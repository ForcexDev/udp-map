"""Convierte lo marcado en píxeles a metros y lo dibuja sobre la foto, junto a lo que ya hay.

  python medir.py calce.json zona.json rasgos.json medidas.json superposicion.png

rasgos.json, en píxeles de la imagen original:
  {"poligonos": {"jardinera": [[285,185],[343,170],[347,255]]},
   "lineas": {"reja": [[262,447],[355,436]]},
   "circulos": {"palmera": [406, 238, 33]}}

MIRA la superposición antes de seguir: rojo es la base, gris OSM y celeste lo nuevo.
"""
import argparse
import math

import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon

from comun import Plano, aplicar, escribir, leer, rotulo

a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
for n in ("calce", "zona", "rasgos", "medidas", "salida"):
    a.add_argument(n)
o = a.parse_args()
calce, zona, rasgos = leer(o.calce), leer(o.zona), leer(o.rasgos)
plano, H = Plano(calce["origen"]), np.array(calce["H"])
inv = np.linalg.inv(H)
r1 = lambda ps: [[round(float(x), 2), round(float(y), 2)] for x, y in ps]
rumbo = lambda p, q: (math.degrees(math.atan2(q[0] - p[0], q[1] - p[1])) + 360) % 360

med = {"origen": calce["origen"], "error_m": calce["error_validacion_m"], "poligonos": {}, "lineas": {}, "circulos": {}}
print(f"error esperado de cada medida: ±{calce['error_validacion_m']:.1f} m\n")
for n, ps in rasgos.get("poligonos", {}).items():
    q = r1(aplicar(H, ps))
    g = Polygon(q)
    caja = g.minimum_rotated_rectangle
    lados = sorted(math.dist(*par) for par in zip(caja.exterior.coords, caja.exterior.coords[1:]))
    med["poligonos"][n] = q
    print(f"{n:24} {g.area:7.1f} m²  caja {lados[-1]:.1f} × {lados[0]:.1f} m{'' if g.is_valid else '  ! se cruza consigo mismo'}")
    print("    lados", " ".join(f"{math.dist(p, s):.1f}m@{rumbo(p, s):.0f}°" for p, s in zip(q, q[1:] + q[:1])))
for n, ps in rasgos.get("lineas", {}).items():
    q = r1(aplicar(H, ps))
    med["lineas"][n] = q
    print(f"{n:24} {sum(math.dist(p, s) for p, s in zip(q, q[1:])):7.1f} m de largo")
for n, (u, v, r) in rasgos.get("circulos", {}).items():
    x, y = r1(aplicar(H, [[u, v]]))[0]
    med["circulos"][n] = [x, y, round(r / calce["px_por_m"], 2)]
    print(f"{n:24} centro {x}, {y}  radio {med['circulos'][n][2]} m")
escribir(o.medidas, med)

im = Image.open(calce["imagen"]).convert("RGB")
k = max(1, 1600 / max(im.size))
im = im.resize((round(im.size[0] * k), round(im.size[1] * k)), Image.LANCZOS)
d = ImageDraw.Draw(im)
px = lambda ps: [tuple(p * k) for p in aplicar(inv, ps)]


def anillo(ps, color, ancho, texto=""):
    q = px(ps)
    d.line(q + q[:1], fill=color, width=ancho)
    if texto:
        rotulo(d, tuple(np.mean(q, 0)), texto, 14)


for x in zona["osm"]:
    anillo([plano.m(c) for c in x["ring"][:-1]], "#bbbbbb", 1)
for f in zona["faculties"]:
    if f["polygon"]:
        anillo([plano.m(c) for c in f["polygon"]["coordinates"][0][:-1]], "#3c82ff", 3)
for b in zona["buildings"]:
    anillo([plano.m(c) for c in b["footprint"]["coordinates"][0][:-1]], "#ff323c", 3, b["short_name"] or b["name"])
for n, q in med["poligonos"].items():
    anillo(q, "#00ffdc", 2, n)
for q in med["lineas"].values():
    d.line(px(q), fill="#ffe03c", width=3)
for n, (x, y, r) in med["circulos"].items():
    (u, v), R = px([[x, y]])[0], r * calce["px_por_m"] * k
    d.ellipse([u - R, v - R, u + R, v + R], outline="#5aff3c", width=2)
im.save(o.salida)
