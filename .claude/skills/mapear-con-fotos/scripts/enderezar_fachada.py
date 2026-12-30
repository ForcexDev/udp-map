"""Endereza una fachada fotografiada de lado y le pone regla: s de 0 a 1, z en metros.

  python enderezar_fachada.py foto.jpg "x,y x,y x,y x,y" salida.png --ancho 32.5 [--alto 20]

Las cuatro esquinas del PLANO de la fachada, en píxeles: arriba-izq, arriba-der, abajo-der,
abajo-izq. `--ancho` es el largo de ese lado de la huella (lo da leer_zona.mjs).

Sin `--alto` lo deduce de la perspectiva, suponiendo que la foto no fue recortada. Con la cámara
nivelada (las verticales salen paralelas) eso no alcanza: da `--fov`, el ángulo VERTICAL de visión.
En una URL de Street View es el número antes de la «y»: «...,75y,210h,95t» → --fov 75.
Contrasta siempre el resultado con pisos × 3,3–4 m.

Lo que sobresale (balcones, aleros) queda corrido: está más cerca de la cámara que el plano.
Las vistas 360 muy abiertas curvan las rectas: usa una captura con poco ángulo.
"""
import argparse
import math

import numpy as np
from PIL import Image, ImageDraw

from comun import rotulo

a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
a.add_argument("foto")
a.add_argument("esquinas")
a.add_argument("salida")
a.add_argument("--ancho", type=float, required=True)
a.add_argument("--alto", type=float)
a.add_argument("--fov", type=float)
o = a.parse_args()
im = Image.open(o.foto).convert("RGB")
si, sd, id_, ii = [np.array(p.split(","), float) for p in o.esquinas.split()]


def proporcion():
    """Ancho/alto real de un rectángulo visto en perspectiva (Zhang y He, 2007)."""
    c = np.array(im.size) / 2
    m1, m2, m3, m4 = [np.append(p - c, 1) for p in (si, sd, ii, id_)]
    k2 = np.dot(np.cross(m1, m4), m3) / np.dot(np.cross(m2, m4), m3)
    k3 = np.dot(np.cross(m1, m4), m2) / np.dot(np.cross(m3, m4), m2)
    n2, n3 = k2 * m2 - m1, k3 * m3 - m1
    if o.fov:
        f2 = (im.size[1] / 2 / math.tan(math.radians(o.fov / 2))) ** 2
    elif min(abs(n2[2]), abs(n3[2])) < 0.02:
        return None  # un par de lados sale paralelo: la focal no se puede despejar
    else:
        f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2])
    if f2 <= 0:
        return None
    largo = lambda n: (n[0] ** 2 + n[1] ** 2) / f2 + n[2] ** 2
    return math.sqrt(largo(n2) / largo(n3))


alto = o.alto
if not alto:
    r = proporcion()
    if r:
        alto = o.ancho / r
        print(f"alto deducido de la perspectiva: {alto:.1f} m (estimación: contrástalo con el número de pisos)")
    else:
        raise SystemExit("No se puede deducir el alto de esta foto: da --fov (está en la URL de Street View) o --alto.")

W = 1500
esc = W / o.ancho
Hh = round(alto * esc)
dst = [(0, 0), (W, 0), (W, Hh), (0, Hh)]
A, b = [], []
for (x, y), (u, v) in zip(dst, (si, sd, id_, ii)):
    A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
    b += [u, v]
recta = im.transform((W, Hh), Image.PERSPECTIVE, np.linalg.solve(np.array(A), np.array(b)), Image.BICUBIC)


def picos(perfil, minimo):
    p = np.convolve(perfil, np.ones(5) / 5, "same")
    orden, sale = np.argsort(p)[::-1], []
    for i in orden:
        if p[i] < p.mean() + p.std() * 0.8 or len(sale) >= 40:
            break
        if all(abs(i - j) > minimo for j in sale):
            sale.append(int(i))
    return sorted(sale)


g = np.asarray(recta.convert("L"), float)
vert = picos(np.abs(np.diff(g, axis=1)).mean(0), esc * 0.35)
hor = picos(np.abs(np.diff(g, axis=0)).mean(1), esc * 0.3)
print("bordes verticales, en s:", " ".join(f"{x / W:.3f}" for x in vert))
print("bordes horizontales, en z:", " ".join(f"{alto - y / esc:.2f}" for y in reversed(hor)))
print("Son pistas (confunden árboles, autos y cables): confirma cada una mirando la imagen.")

lienzo = Image.new("RGB", (W + 60, Hh + 40), "#111")
lienzo.paste(recta, (60, 0))
d = ImageDraw.Draw(lienzo, "RGBA")
for i in range(21):
    x = 60 + W * i / 20
    d.line([(x, 0), (x, Hh)], fill=(255, 240, 0, 170 if i % 2 == 0 else 80))
    if i % 2 == 0:
        rotulo(d, (min(x, W + 40), Hh + 18), f"{i / 20:.1f}", 15)
for z in range(math.ceil(alto)):
    y = Hh - z * esc
    d.line([(60, y), (W + 60, y)], fill=(0, 230, 255, 170 if z % 2 == 0 else 80))
    rotulo(d, (30, max(10, y - 2)), f"{z} m", 14)
lienzo.save(o.salida)
