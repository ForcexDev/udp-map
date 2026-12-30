"""Calza una imagen cenital con el mapa: de píxeles a metros, diciendo cuánto se equivoca.

  python calzar.py control.json zona.json calce.json [--modelo auto|semejanza|afin|homografia]

control.json: {"imagen": "ruta.jpg", "puntos": [{"n": "esq NO", "px": [152, 1212], "m": [-45.7, -0.3]}]}
  En vez de "m" vale "lnglat". Usa 8 o más esquinas a ras de suelo, repartidas por TODA la zona.

El error honesto es el de validación (dejar un punto fuera y predecirlo), no el del ajuste:
un modelo con más parámetros siempre ajusta mejor los puntos que ya vio.
"""
import argparse
import math

import numpy as np

from comun import Plano, aplicar, escribir, leer

MINIMO = {"semejanza": 3, "afin": 5, "homografia": 7}


def ajustar(modelo, P, Q):
    # Se normaliza para que el sistema no mezcle píxeles (miles) con unos.
    c, s = P.mean(0), P.std() or 1
    N = np.array([[1 / s, 0, -c[0] / s], [0, 1 / s, -c[1] / s], [0, 0, 1]])
    A, b = [], []
    for (u, v), (x, y) in zip((P - c) / s, Q):
        if modelo == "semejanza":  # v crece hacia abajo e y hacia el norte: hay reflexión
            A += [[u, v, 1, 0], [-v, u, 0, 1]]
        elif modelo == "afin":
            A += [[u, v, 1, 0, 0, 0], [0, 0, 0, u, v, 1]]
        else:
            A += [[u, v, 1, 0, 0, 0, -x * u, -x * v], [0, 0, 0, u, v, 1, -y * u, -y * v]]
        b += [x, y]
    k = np.linalg.lstsq(np.array(A), np.array(b), rcond=None)[0]
    if modelo == "semejanza":
        H = np.array([[k[0], k[1], k[2]], [k[1], -k[0], k[3]], [0, 0, 1]])
    elif modelo == "afin":
        H = np.array([[*k[:3]], [*k[3:]], [0, 0, 1]])
    else:
        H = np.array([[*k[:3]], [*k[3:6]], [k[6], k[7], 1]])
    return H @ N


def validacion(modelo, P, Q):
    e = [np.hypot(*(aplicar(ajustar(modelo, np.delete(P, i, 0), np.delete(Q, i, 0)), P[i])[0] - Q[i])) for i in range(len(P))]
    return math.sqrt(np.mean(np.square(e)))


a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
a.add_argument("control")
a.add_argument("zona")
a.add_argument("salida")
a.add_argument("--modelo", default="auto", choices=["auto", *MINIMO])
o = a.parse_args()

control, zona = leer(o.control), leer(o.zona)
plano = Plano(zona["origen"])
pts = control["puntos"]
P = np.array([p["px"] for p in pts], float)
Q = np.array([p["m"] if "m" in p else plano.m(p["lnglat"]) for p in pts], float)
if len(P) < 4:
    raise SystemExit("Hacen falta al menos 4 puntos; con 8 el error ya es creíble.")

errores = {m: validacion(m, P, Q) for m, n in MINIMO.items() if len(P) > n}
modelo = o.modelo
if modelo == "auto":
    # Una satelital a plomo es una semejanza. Solo se complica si de verdad predice mejor.
    modelo = "semejanza"
    if errores.get("afin", 9e9) < errores["semejanza"] * 0.8:
        modelo = "afin"
H = ajustar(modelo, P, Q)
R = aplicar(H, P) - Q
d = np.hypot(*R.T)
rms = math.sqrt(np.mean(d**2))
escala = 1 / math.sqrt(abs(np.linalg.det(H[:2, :2])))
giro = math.degrees(math.atan2(H[0, 1], H[0, 0]))
print(f"modelo {modelo} · {escala:.2f} px/m · giro {giro:+.2f}°")
print("error de validación:", ", ".join(f"{m} {e:.2f} m" for m, e in errores.items()))
print(f"error del ajuste: {rms:.2f} m, máximo {d.max():.2f} m\n")
corte = max(1.5, 2.5 * np.median(d))
for p, r, e in zip(pts, R, d):
    print(f"  {p.get('n', '?'):14} {r[0]:+6.2f} {r[1]:+6.2f}  {e:5.2f} m{'   ← ¿esquina equivocada o techo inclinado?' if e > corte else ''}")
if np.ptp(P, 0).min() < 0.3 * np.ptp(P, 0).max():
    print("\n! Los puntos casi forman una línea: fuera de ella el error es mucho mayor.")
escribir(o.salida, {
    "imagen": control["imagen"], "origen": zona["origen"], "modelo": modelo, "H": H.tolist(),
    "px_por_m": escala, "error_validacion_m": errores.get(modelo, rms), "puntos": len(P),
})
