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
MAX_OUTDOOR_PRISMS_WARN = 600
MAX_OUTDOOR_AREA_NAME_LEN = 24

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
facultades_zona = {f["id"]: f for f in zona["faculties"]}
facultad = facultades_zona.get(fac)
if not facultad or not facultad["polygon"]:
    raise SystemExit(f"«{fac}» no tiene perímetro en la zona: trázalo primero en /admin/mapeo. No se inventa.")


def poligono(nombre, anillo, huecos=()):
    g = Polygon(anillo, huecos)
    if not g.is_valid:
        errores.append(f"{nombre}: el contorno se cruza consigo mismo")
        g = g.buffer(0)
    if g.area < 0.05:
        errores.append(f"{nombre}: no tiene superficie")
    return g


def estimar_prismas_elemento(tipo, forma, base, alto):
    if tipo == "tree":
        return 16
    if tipo == "palm":
        return 33
    if tipo == "lamp":
        return 2
    if tipo in ("bin", "bollard", "lawn", "slab"):
        return 1
    if tipo == "bench":
        return 2
    if tipo == "wall":
        return max(1, len(forma.coords) - 1)
    if tipo == "fence":
        return max(3, int(round(forma.length / 0.55)) + 3)
    if tipo == "ramp":
        return 6
    if tipo == "stairs":
        return min(24, max(2, int(round((alto - base) / 0.17))))
    if tipo == "planter":
        return 1 + max(3, len(forma.exterior.coords) - 1)
    if tipo == "canopy":
        return 16
    return 1


# ── Perímetros como van a quedar (facultad principal y vecinas opcionales) ──
perimetros = {
    fid: Polygon(m(f["polygon"]))
    for fid, f in facultades_zona.items()
    if f.get("polygon")
}
perimetros_tocados = {}
if "perimetro" in plan:
    perimetros_tocados[fac] = plan["perimetro"]
for fid, anillo in plan.get("perimetros", {}).items():
    if fid not in facultades_zona:
        errores.append(f"perimetro {fid}: no existe en zona.json")
        continue
    perimetros_tocados[fid] = anillo
for fid, anillo in perimetros_tocados.items():
    perimetros[fid] = poligono(f"perimetro {fid}", anillo)

perimetro = perimetros[fac]

# Solapes entre perímetros de facultades vecinas cargadas en zona.json
fids = sorted(perimetros)
for i, fa in enumerate(fids):
    for fb in fids[i + 1 :]:
        solape = perimetros[fa].intersection(perimetros[fb]).area
        if solape > 0.5:
            destino = errores if (fa in perimetros_tocados or fb in perimetros_tocados) else avisos
            destino.append(
                f"perimetros {fa} y {fb} se solapan {solape:.2f} m² "
                "(comparte vértices exactos en medianeras y uniones en T)"
            )

# ── Edificios como van a quedar ──
edificios = {i: Polygon(m(b["footprint"])) for i, b in viejos.items() if b["faculty_id"] == fac}
edificios_vecinos = {i: Polygon(m(b["footprint"])) for i, b in viejos.items() if b["faculty_id"] != fac}
edificios_tocados = set()

for e in plan.get("edificios", []):
    bid = e["id"]
    edificios_tocados.add(bid)
    if "nuevo" not in e and bid not in viejos:
        errores.append(f"{bid}: no existe en la base y no trae «nuevo»")
    if "nuevo" in e and "huella" not in e:
        errores.append(f"{bid}: un edificio nuevo necesita «huella»")
    if "huella" in e:
        edificios[bid] = poligono(bid, e["huella"])
        if bid in viejos:
            antes = Polygon(m(viejos[bid]["footprint"]))
            corrido = antes.centroid.distance(edificios[bid].centroid)
            print(f"{bid}: se corre {corrido:.1f} m, de {antes.area:.0f} a {edificios[bid].area:.0f} m²")
            if corrido > 0.3:
                avisos.append(
                    f"{bid}: huella modificada ({corrido:.1f} m); si tiene frontis en STREET_FACADES, "
                    "verifica que streetEdge() mantenga rumbo y largo de calle"
                )
    # Higiene de metadatos (evita color NULL rojo en /admin/mapeo y etiquetas vacías)
    prev = viejos.get(bid, {})
    nuevo_meta = e.get("nuevo", {})
    color_final = e.get("color", nuevo_meta.get("color", prev.get("color")))
    corto_final = e.get("corto", nuevo_meta.get("corto", prev.get("short_name")))
    techo_final = e.get("techo", nuevo_meta.get("techo", prev.get("roof_style")))
    if not color_final:
        avisos.append(f"{bid}: queda con color NULL (asigna un tono piedra/pizarra sobrio)")
    if not corto_final:
        avisos.append(f"{bid}: queda sin short_name (útil en zoom 17–18)")
    if not techo_final:
        avisos.append(f"{bid}: queda sin roof_style (flat, mansard o hip)")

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
        if len(x["nombre"]) > MAX_OUTDOOR_AREA_NAME_LEN:
            avisos.append(
                f"área «{x['nombre']}»: nombre largo ({len(x['nombre'])} chars), puede desbordar en móvil 390 px"
            )

# Edificios fuera de perímetro o pisando vecinos de otras facultades
for bid, g in edificios.items():
    fuera = g.difference(perimetro).area
    if fuera > 3.0 and bid in edificios_tocados:
        errores.append(f"{bid}: {fuera:.1f} m² fuera del perímetro de {fac}")
    elif fuera > 0.8:
        avisos.append(f"{bid}: {fuera:.1f} m² fuera del perímetro de {fac}")
    for nbid, ng in edificios_vecinos.items():
        solape = g.intersection(ng).area
        if solape > 0.5:
            destino = errores if bid in edificios_tocados else avisos
            destino.append(f"{bid} se solapa {solape:.2f} m² con edificio vecino {nbid}")

suelo = {**edificios, **zonas}
for n, g in zonas.items():
    fuera = g.difference(perimetro).area
    if fuera > max(2.0, g.area * 0.02):
        avisos.append(f"{n}: {fuera:.1f} m² fuera del perímetro")
nombres = list(suelo)
for i, p in enumerate(nombres):
    for q in nombres[i + 1 :]:
        s = suelo[p].intersection(suelo[q]).area
        umbral = 1.0 if (p in edificios and q in edificios) else max(3.0, 0.02 * min(suelo[p].area, suelo[q].area))
        if s > umbral:
            avisos.append(f"{p} y {q} se pisan {s:.1f} m²")
cubierto = unary_union([g.buffer(0) for g in suelo.values()]).intersection(perimetro)
cobertura = 100 * cubierto.area / perimetro.area if perimetro.area > 0 else 0
print(f"cobertura del perímetro: {cobertura:.1f} %")
if perimetro.area > 0 and cobertura < 85.0:
    avisos.append(
        f"cobertura del perímetro baja ({cobertura:.1f} %): revisa que no haya diagonales o terreno vecino encerrado"
    )
for h in getattr(perimetro.difference(cubierto).buffer(-0.5), "geoms", []):
    if h.area > 15:
        avisos.append(f"hueco sin mapear de {h.area:.0f} m² cerca de ({h.centroid.x:.0f}, {h.centroid.y:.0f})")

# ── Elementos ──
construido = unary_union([g.buffer(-0.4) for g in edificios.values()]) if edificios else Polygon()
elementos = []
prismas_elementos = 0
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
    if base < 1 and k != "canopy" and not construido.is_empty and forma.intersects(construido):
        avisos.append(f"{n}: queda dentro de un edificio")
    prismas_elementos += estimar_prismas_elemento(k, forma, base, alto)
    elementos.append((k, geo, base, alto, e.get("ancho"), e.get("color")))

if prismas_elementos:
    print(f"prismas 3D estimados en elementos exteriores: ~{prismas_elementos}")
    if prismas_elementos > MAX_OUTDOOR_PRISMS_WARN:
        avisos.append(
            f"presupuesto exterior alto (~{prismas_elementos} prismas > {MAX_OUTDOOR_PRISMS_WARN}): "
            "reduce árboles/rejas repetitivas o agrupa con lawn/planter para cuidar FPS en móvil"
        )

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
q_arr = lambda xs: "null" if xs is None else "array[" + ", ".join(q(x) for x in xs) + "]::text[]"
J = lambda g: q(json.dumps(g, separators=(",", ":"))) + "::jsonb"
pg = lambda r: {"type": "Polygon", "coordinates": [[plano.lnglat(p) for p in r] + [plano.lnglat(r[0])]]}
nombre = o.salida.replace("\\", "/").split("/")[-1]
sube, baja = [], []

facs_guard = sorted({fac, *perimetros_tocados.keys()})
tocados = [e["id"] for e in plan.get("edificios", []) if e["id"] in viejos]
areas_viejas = {x["id"]: x for x in zona["areas"]}
condiciones = [
    f"(select count(*) from public.faculties where id in ({', '.join(map(q, facs_guard))})) = {len(facs_guard)}"
]
if tocados:
    condiciones.append(f"(select count(*) from public.buildings where id in ({', '.join(map(q, tocados))})) = {len(tocados)}")
if reusadas:
    condiciones.append(f"(select count(*) from public.areas where id in ({', '.join(map(q, sorted(reusadas)))})) = {len(reusadas)}")
sube.append(
    "do $$\nbegin\n  if not ("
    + "\n    and ".join(condiciones)
    + ") then\n    raise exception 'Esta base no es la que se midió: no se cambia nada.';\n  end if;\nend $$;"
)

for fid, anillo in perimetros_tocados.items():
    poly_new = pg(anillo)
    c_m = perimetros[fid].centroid
    c_lng, c_lat = plano.lnglat((c_m.x, c_m.y))
    sube.append(
        f"update public.faculties set lat = {c_lat:.7f}, lng = {c_lng:.7f}, polygon = {J(poly_new)}\n  where id = {q(fid)};"
    )
    f_prev = facultades_zona[fid]
    baja.append(
        f"update public.faculties set lat = {q(f_prev['lat'])}, lng = {q(f_prev['lng'])}, polygon = {J(f_prev['polygon'])}\n  where id = {q(fid)};"
    )

for e in plan.get("edificios", []):
    i = e["id"]
    if i in viejos:
        nuevo, antes = [], []
        if "huella" in e:
            nuevo.append(f"footprint = {J(pg(e['huella']))}")
            antes.append(f"footprint = {J(viejos[i]['footprint'])}")
        for campo, col in (
            ("techo", "roof_style"),
            ("alto", "height_m"),
            ("color", "color"),
            ("nombre", "name"),
            ("corto", "short_name"),
        ):
            if campo in e:
                nuevo.append(f"{col} = {q(e[campo])}")
                antes.append(f"{col} = {q(viejos[i].get(col))}")
        if "aliases" in e:
            nuevo.append(f"aliases = {q_arr(e['aliases'])}")
            antes.append(f"aliases = {q_arr(viejos[i].get('aliases'))}")
        if nuevo:
            sube.append(f"update public.buildings set {', '.join(nuevo)}\n  where id = {q(i)};")
            baja.append(f"update public.buildings set {', '.join(antes)}\n  where id = {q(i)};")
    else:
        v = e["nuevo"]
        pisos = v.get("pisos", [1])
        sube.append(
            "insert into public.buildings\n  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)\n"
            f"values ({q(i)}, {q(fac)}, {q(v['nombre'])}, {q(v.get('corto'))}, {J(pg(e['huella']))}, {1 if 1 in pisos else pisos[0]}, {q(v.get('alto'))}, {q(v.get('color'))}, {q(e.get('techo', v.get('techo')))})\n"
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
