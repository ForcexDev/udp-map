"""Alturas por la sombra, y dónde estaba el sol.

  python altura.py sol --lugar -33.4527,-70.661 --utc 2025-08-15T17:30
  python altura.py sombra --largo 10.6 --utc 2025-08-15T17:30 --lugar -33.4527,-70.661
  python altura.py sombra --largo 10.6 --ref-alto 20 --ref-largo 26.4

`--largo` son metros desde el PIE hasta la punta de la sombra, medidos en la dirección del sol
(no perpendicular al muro) y sobre suelo a la misma cota. Sin fecha exacta usa la referencia:
otro edificio de alto conocido en la MISMA imagen. Sale más confiable que adivinar la hora.
"""
import argparse
import math
from datetime import datetime, timezone


def sol(lat, lng, t):
    """Rumbo (desde el norte) y elevación, en grados. Aproximación de la NOAA, error < 0,1°."""
    dia = (t - datetime(2000, 1, 1, 12, tzinfo=timezone.utc)).total_seconds() / 86400
    g = math.radians((357.529 + 0.98560028 * dia) % 360)
    q = (280.459 + 0.98564736 * dia) % 360
    L = math.radians(q + 1.915 * math.sin(g) + 0.020 * math.sin(2 * g))
    e = math.radians(23.439 - 3.6e-7 * dia)
    asc = math.atan2(math.cos(e) * math.sin(L), math.cos(L))
    dec = math.asin(math.sin(e) * math.sin(L))
    ha = math.radians((280.46061837 + 360.98564736629 * dia + lng) % 360) - asc
    f = math.radians(lat)
    alto = math.asin(math.sin(f) * math.sin(dec) + math.cos(f) * math.cos(dec) * math.cos(ha))
    az = math.atan2(-math.sin(ha), math.tan(dec) * math.cos(f) - math.sin(f) * math.cos(ha))
    return math.degrees(az) % 360, math.degrees(alto)


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("que", choices=["sol", "sombra"])
    a.add_argument("--lugar", help="lat,lng")
    a.add_argument("--utc", help="fecha y hora UTC; Chile es UTC-3 en verano y UTC-4 en invierno")
    a.add_argument("--largo", type=float)
    a.add_argument("--ref-alto", type=float)
    a.add_argument("--ref-largo", type=float)
    # `--lugar -33.4,...` empieza con guion y argparse lo tomaría por opción.
    import sys
    argv = sys.argv[1:]
    for i, x in enumerate(argv[:-1]):
        if x == "--lugar":
            argv[i : i + 2] = [f"--lugar={argv[i + 1]}", ""]
    o = a.parse_args([x for x in argv if x])
    if o.ref_alto and o.ref_largo:
        por_metro = o.ref_largo / o.ref_alto
        print(f"calibrado: {por_metro:.2f} m de sombra por metro de alto")
    elif o.lugar and o.utc:
        lat, lng = map(float, o.lugar.split(","))
        az, el = sol(lat, lng, datetime.fromisoformat(o.utc).replace(tzinfo=timezone.utc))
        if el <= 0:
            raise SystemExit("A esa hora el sol está bajo el horizonte: revisa la hora UTC.")
        por_metro = 1 / math.tan(math.radians(el))
        print(f"sol en {az:.0f}°, a {el:.1f}° sobre el horizonte. La sombra cae hacia {(az + 180) % 360:.0f}° y mide {por_metro:.2f} m por metro")
    else:
        a.error("da --lugar y --utc, o --ref-alto y --ref-largo")
    if o.que == "sombra":
        if o.largo is None:
            a.error("falta --largo")
        print(f"alto estimado: {o.largo / por_metro:.1f} m")
