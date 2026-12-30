"""Recorta, amplía y numera una imagen, para leer coordenadas de píxel sin adivinar.

  python rejilla.py foto.jpg salida.png [--caja 100,50,600,400] [--zoom 2] [--paso 50] [--sombras 0.6]

Los números son SIEMPRE píxeles de la imagen original. `--sombras` < 1 aclara lo oscuro.
"""
import argparse

from PIL import Image, ImageDraw

from comun import rotulo

a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
a.add_argument("imagen")
a.add_argument("salida")
a.add_argument("--caja", help="x0,y0,x1,y1")
a.add_argument("--zoom", type=float)
a.add_argument("--paso", type=int, default=50)
a.add_argument("--sombras", type=float, default=1)
o = a.parse_args()

im = Image.open(o.imagen).convert("RGB")
print("tamaño real", im.size, "(las miniaturas del chat pueden venir reducidas: mide sobre este archivo)")
x0, y0, x1, y1 = map(int, o.caja.split(",")) if o.caja else (0, 0, *im.size)
zoom = o.zoom or max(0.3, min(6, 1500 / max(x1 - x0, y1 - y0)))
im = im.crop((x0, y0, x1, y1)).resize((round((x1 - x0) * zoom), round((y1 - y0) * zoom)), Image.LANCZOS)
if o.sombras != 1:
    im = im.point([round(255 * (v / 255) ** o.sombras) for v in range(256)] * 3)
d = ImageDraw.Draw(im, "RGBA")
for x in range(-(-x0 // o.paso) * o.paso, x1, o.paso):
    X = (x - x0) * zoom
    d.line([(X, 0), (X, im.size[1])], fill=(255, 240, 0, 130))
    rotulo(d, (X + 3, 10), str(x), 13, "#ffd0d0", "lm")
for y in range(-(-y0 // o.paso) * o.paso, y1, o.paso):
    Y = (y - y0) * zoom
    d.line([(0, Y), (im.size[0], Y)], fill=(255, 240, 0, 130))
    rotulo(d, (3, Y + 9), str(y), 13, "#ffd0d0", "lm")
im.save(o.salida)
