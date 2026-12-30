"""Revisa un plan de mapeo y, si está sano, escribe el SQL para aplicarlo y el que lo deshace.

  python plan_a_sql.py plan.json zona.json supabase/seed/<nombre>        → <nombre>.sql y <nombre>.down.sql
  python plan_a_sql.py plan.json zona.json --solo-revisar

El formato de plan.json está en references/datos-y-sql.md. No escribe nada con errores graves.
"""
import argparse
import json
import math

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

from comun import Plano, leer

PUNTO = {"tree", "palm", "lamp", "bin", "bollard"}
LINEA = {"bench", "fence", "wall", "stairs", "ramp"}
AREA = {"lawn", "planter", "slab", "canopy"}

a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
a.add_argument("plan")
a.add_argument("zona")
a.add_argument("salida", nargs="?")
a.add_argument("--solo-revisar", action="store_true")
o = a.parse_args()
plan, zona = leer(o.plan), leer(o.zona)
fac = plan["facultad"]
plano = Plano(zona["origen"])
errores, avisos = [], []

m = lambda g: [plano.m(c) for c in g["coordinates"][0][:-1]]
viejos = {b["id"]: b for b in zona["buildings"]}
facultad = next((f for f in zona["faculties"] if f["id"] == fac), None)
if not facultad or not facultad["polygon"]:
    raise SystemExit(f"«{fac}» no tiene perímetro en la zona: trázalo primero en /admin/mapeo. No se inventa.")
perimetro = Polygon(m(facultad["polygon"]))


def poligono(nombre, anillo, huecos=()):
    g = Polygon(anillo, huecos)
    if not g.is_valid:
        errores.append(f"{nombre}: el contorno se cruza consigo mismo")
        g = g.buffer(0)
    if g.area < 0.05:
        errores.append(f"{nombre}: no tiene superficie")
    return g


# ── Edificios como van a quedar ──
edificios = {i: Polygon(m(b["footprint"])) for i, b in viejos.items() if b["faculty_id"] == fac}
for e in plan.get("edificios", []):
    if "nuevo" not in e and e["id"] not in viejos:
        errores.append(f"{e['id']}: no existe en la base y no trae «nuevo»")
    if "nuevo" in e and "huella" not in e:
        errores.append(f"{e['id']}: un edificio nuevo necesita «huella»")
    if "huella" in e:
        edificios[e["id"]] = poligono(e["id"], e["huella"])
        if e["id"] in viejos:
            antes = Polygon(m(viejos[e["id"]]["footprint"]))
            corrido = antes.centroid.distance(edificios[e["id"]].centroid)
            print(f"{e['id']}: se corre {corrido:.1f} m, de {antes.area:.0f} a {edificios[e['id']].area:.0f} m²")

reusadas = {x["id"] for x in plan.get("areas", []) if x.get("id")}
zonas = {
    x["name"]: Polygon(m(x["polygon"]))
    for x in zona["areas"]
    if x["faculty_id"] == fac and x["building_id"] is None and x["id"] not in reusadas and x["kind"] not in ("stairs", "elevator")
}
for x in plan.get("areas", []):
    g = poligono(x["nombre"], x["poligono"])
    if x.get("edificio"):
        if x.get("piso") in (None, 0):
            errores.append(f"{x['nombre']}: un área interior lleva piso, y el 0 no existe")
        dentro = edificios.get(x["edificio"])
        if dentro is None:
            errores.append(f"{x['nombre']}: el edificio {x['edificio']} no existe")
        elif g.difference(dentro.buffer(1)).area > 0.5:
            errores.append(f"{x['nombre']}: se sale de su edificio más de 1 m")
    else:
        zonas[x["nombre"]] = g

suelo = {**edificios, **zonas}
for n, g in suelo.items():
    fuera = g.difference(perimetro).area
    if fuera > max(3, g.area * 0.02):
        avisos.append(f"{n}: {fuera:.0f} m² fuera del perímetro")
nombres = list(suelo)
for i, p in enumerate(nombres):
    for q in nombres[i + 1 :]:
        s = suelo[p].intersection(suelo[q]).area
        # Con ±1 m de error, dos bordes largos se rozan. Más que eso es otra cosa.
        if s > max(5, 0.03 * min(suelo[p].area, suelo[q].area)):
            avisos.append(f"{p} y {q} se pisan {s:.0f} m²")
cubierto = unary_union([g.buffer(0) for g in suelo.values()]).intersection(perimetro)
print(f"cobertura del perímetro: {100 * cubierto.area / perimetro.area:.1f} %")
for h in getattr(perimetro.difference(cubierto).buffer(-0.5), "geoms", []):
    if h.area > 15:
        avisos.append(f"hueco sin mapear de {h.area:.0f} m² cerca de ({h.centroid.x:.0f}, {h.centroid.y:.0f})")

# ── Elementos ──
construido = unary_union([g.buffer(-0.4) for g in edificios.values()])
elementos = []
for i, e in enumerate(plan.get("elementos", [])):
    n, k, g = f"elemento {i} ({e['tipo']})", e["tipo"], e["geom"]
    base, alto = e.get("base", 0), e["alto"]
    if k not in PUNTO | LINEA | AREA:
        errores.append(f"{n}: tipo desconocido; los válidos están en el CHECK de outdoor_elements")
        continue
    if alto <= base:
        errores.append(f"{n}: el alto ({alto}) debe superar la base ({base}); es la cota final, no el espesor")
    ll = plano.lnglat
    if k in PUNTO:
        forma, geo = Point(g), {"type": "Point", "coordinates": ll(g)}
    elif k in LINEA:
        forma, geo = LineString(g), {"type": "LineString", "coordinates": [ll(p) for p in g]}
    else:
        anillos = [g, *e.get("huecos", [])]
        forma = poligono(n, g, e.get("huecos", []))
        geo = {"type": "Polygon", "coordinates": [[ll(p) for p in r] + [ll(r[0])] for r in anillos]}
    if not perimetro.buffer(1).contains(forma):
        avisos.append(f"{n}: sale del perímetro")
    if base < 1 and k != "canopy" and forma.intersects(construido):
        avisos.append(f"{n}: queda dentro de un edificio")
    elementos.append((k, geo, base, alto, e.get("ancho"), e.get("color")))

for x in avisos:
    print("  aviso:", x)
for x in errores:
    print("  ERROR:", x)
if errores:
    raise SystemExit("Corrige los errores: no se escribió nada.")
if o.solo_revisar or not o.salida:
    raise SystemExit(0)

# ── SQL ──
q = lambda s: "null" if s is None else str(s) if isinstance(s, (int, float)) else "'" + str(s).replace("'", "''") + "'"
J = lambda g: q(json.dumps(g, separators=(",", ":"))) + "::jsonb"
pg = lambda r: {"type": "Polygon", "coordinates": [[plano.lnglat(p) for p in r] + [plano.lnglat(r[0])]]}
nombre = o.salida.replace("\\", "/").split("/")[-1]
sube, baja = [], []

tocados = [e["id"] for e in plan.get("edificios", []) if e["id"] in viejos]
areas_viejas = {x["id"]: x for x in zona["areas"]}
condiciones = [f"(select count(*) from public.faculties where id = {q(fac)}) = 1"]
if tocados:
    condiciones.append(f"(select count(*) from public.buildings where id in ({', '.join(map(q, tocados))})) = {len(tocados)}")
if reusadas:
    condiciones.append(f"(select count(*) from public.areas where id in ({', '.join(map(q, sorted(reusadas)))})) = {len(reusadas)}")
sube.append(
    "do $$\nbegin\n  if not ("
    + "\n    and ".join(condiciones)
    + ") then\n    raise exception 'Esta base no es la que se midió: no se cambia nada.';\n  end if;\nend $$;"
)
for e in plan.get("edificios", []):
    i = e["id"]
    if i in viejos:
        nuevo, antes = [], []
        if "huella" in e:
            nuevo.append(f"footprint = {J(pg(e['huella']))}")
            antes.append(f"footprint = {J(viejos[i]['footprint'])}")
        for campo, col in (("techo", "roof_style"), ("alto", "height_m"), ("color", "color")):
            if campo in e:
                nuevo.append(f"{col} = {q(e[campo])}")
                antes.append(f"{col} = {q(viejos[i].get(col))}")
        if nuevo:
            sube.append(f"update public.buildings set {', '.join(nuevo)}\n  where id = {q(i)};")
            baja.append(f"update public.buildings set {', '.join(antes)}\n  where id = {q(i)};")
    else:
        v = e["nuevo"]
        pisos = v.get("pisos", [1])
        sube.append(
            "insert into public.buildings\n  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)\n"
            f"values ({q(i)}, {q(fac)}, {q(v['nombre'])}, {q(v.get('corto'))}, {J(pg(e['huella']))}, {1 if 1 in pisos else pisos[0]}, {q(v.get('alto'))}, {q(v.get('color'))}, {q(e.get('techo'))})\n"
            "on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;"
        )
        sube.append("insert into public.building_floors (building_id, level) values\n  " + ", ".join(f"({q(i)}, {p})" for p in pisos) + "\non conflict do nothing;")
        baja.insert(0, f"delete from public.buildings where id = {q(i)};")
filas = []
for x in plan.get("areas", []):
    if x.get("id"):
        v = areas_viejas[x["id"]]
        sube.append(f"update public.areas set name = {q(x['nombre'])}, kind = {q(x['tipo'])}, polygon = {J(pg(x['poligono']))}\n  where id = {q(x['id'])};")
        baja.append(f"update public.areas set name = {q(v['name'])}, kind = {q(v['kind'])}, polygon = {J(v['polygon'])}\n  where id = {q(v['id'])};")
        continue
    ed, piso = x.get("edificio"), x.get("piso")
    donde = f"building_id = {q(ed)} and floor = {piso}" if ed else "building_id is null"
    borrar = f"delete from public.areas\n  where faculty_id = {q(fac)} and {donde} and name = {q(x['nombre'])};"
    if any(v["name"] == x["nombre"] and v["building_id"] == ed and v["floor"] == piso for v in zona["areas"]):
        raise SystemExit(f"Ya existe un área «{x['nombre']}» ahí: pon su «id» para corregirla en vez de crear otra.")
    sube.append(borrar)
    baja.insert(0, borrar)
    filas.append(f"  ({q(fac)}, {q(ed)}, {q(piso)}, {q(x['tipo'])}, {q(x.get('custom'))}, {q(x['nombre'])}, {J(pg(x['poligono']))})")
if filas:
    sube.append("insert into public.areas (faculty_id, building_id, floor, kind, custom_kind, name, polygon) values\n" + ",\n".join(filas) + ";")


def insertar(xs, desde=0):
    return (
        "insert into public.outdoor_elements\n  (faculty_id, kind, geometry, base_m, height_m, size_m, color, sort_order) values\n"
        + ",\n".join(f"  ({q(fac)}, {q(k)}, {J(g)}, {b}, {h}, {q(s)}, {q(c)}, {desde + i})" for i, (k, g, b, h, s, c) in enumerate(xs))
        + ";"
    )


if elementos:
    previos = sorted((e for e in zona["outdoor_elements"] if e["faculty_id"] == fac), key=lambda e: e["sort_order"])
    if plan.get("reemplazar_elementos"):
        todos = f"delete from public.outdoor_elements where faculty_id = {q(fac)};"
        sube += [todos, insertar(elementos)]
        baja.insert(0, todos)
        if previos:
            baja.append(insertar([(e["kind"], e["geometry"], e["base_m"], e["height_m"], e["size_m"], e["color"]) for e in previos]))
    else:
        # Un tramo propio de sort_order permite repetir el script sin duplicar ni tocar lo demás.
        desde = previos[-1]["sort_order"] + 1 if previos else 0
        tramo = f"delete from public.outdoor_elements\n  where faculty_id = {q(fac)} and sort_order between {desde} and {desde + len(elementos) - 1};"
        sube += [tramo, insertar(elementos, desde)]
        baja.insert(0, tramo)

raya = "-- " + "=" * 76
for sufijo, partes, titulo in (
    (".sql", sube, f"{plan.get('titulo', nombre)}\n--\n-- Son DATOS, no esquema. {plan.get('nota', '')}\n-- APLICAR A MANO en el SQL Editor. Se puede repetir. Deshacer: {nombre}.down.sql"),
    (".down.sql", baja, f"Deshace {nombre}.sql con lo que había en la base al medir.\n-- OJO: pisa lo que se haya editado después."),
):
    with open(o.salida + sufijo, "w", encoding="utf8", newline="\n") as f:
        f.write(f"{raya}\n-- {titulo}\n{raya}\n\nbegin;\n\n" + "\n\n".join(partes) + "\n\ncommit;\n")
    print("escrito", o.salida + sufijo)
