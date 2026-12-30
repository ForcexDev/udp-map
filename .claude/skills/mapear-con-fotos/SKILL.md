---
name: mapear-con-fotos
description: Mapea edificios, patios, fachadas, techos y zonas de UDP Map a partir de fotos (satelital, Street View, 360, aéreas o de celular), con georreferencia, medidas, validación topológica, SQL reversible y modelado 3D estilo Mapbox. Úsala SIEMPRE que el usuario mande imágenes de una facultad, sede, patio, frontis o techo, o pida mapear, trazar, modelar, corregir una huella, «que se vea realista», «que quede clean», agregar árboles, rejas, rampas o escaleras, o seguir con otra facultad, aunque no nombre la skill.
---

# Mapear con fotos

Las fotos dicen **qué hay**; la satelital calzada dice **dónde y cuánto mide**; la base dice **qué se
cree hoy**. El trabajo es hacer que las tres coincidan, y decir con números cuánto te puedes equivocar.

Lee `CLAUDE.md` y [docs/referencia/repositorio.md](../../../docs/referencia/repositorio.md) antes de tocar
código. Los scripts viven en `scripts/` de esta carpeta y piden Python con `numpy`, `pillow` y `shapely`.
Guarda lo intermedio en una carpeta temporal, nunca en el repo.

| Para… | Usa |
| --- | --- |
| Saber qué hay mapeado y qué dice OSM | `leer_zona.mjs` |
| Leer coordenadas de píxel | `rejilla.py` |
| Pasar de píxeles a metros, con su error | `calzar.py` |
| Medir y dibujar encima de la foto | `medir.py` |
| Sacar alturas por sombra, o la hora solar | `altura.py` |
| Poner de frente una fachada fotografiada de lado | `enderezar_fachada.py` |
| Validar y generar el SQL con su vuelta atrás | `plan_a_sql.py` |

Cada script explica su formato con `--help`. Cuándo confiar en cada medida:
[references/topografia.md](references/topografia.md).

## 1. Entiende las fotos antes de medir

Haz una ficha de cada foto: tipo, desde dónde, hacia dónde mira y qué confirma. La orientación decide
todo: mirando hacia el oeste, la izquierda es el **sur**. Dedúcela con dos cosas que también aparezcan
en la satelital (una torre vecina, una esquina), no con el nombre que alguien le puso.

Cuenta en las fotos lo que no se ve desde arriba: pisos, vanos por piso, puertas, qué va retranqueado.
Un conteo es un dato exacto aunque el ancho sea estimado. Contrasta también directamente en **Google Maps
(vista globo 3D inclinada en los 4 rumbos y Street View)**: detecta medianeras reales sin brecha, esquinas
ajenas que en 2D parecen del mismo lote, colores de cubierta y alturas relativas entre edificios vecinos.

Lo que dice el usuario sobre el lugar pesa más que tu lectura: conoce el sitio. Si contradice la imagen,
vuelve a mirarla con su explicación. Un «suelo verde oscuro» resultó ser el techo de un edificio con un
túnel debajo, y la explicación estaba en una foto que ya teníamos.

## 2. Lee lo que ya existe

```bash
node .claude/skills/mapear-con-fotos/scripts/leer_zona.mjs ingenieria "$TMP/zona.json"
```

Imprime todo en metros. Fíjate en lo que falta, en nombres de relleno («Edificio») y en si la base ya
calza con OSM. **No corrijas una huella que ya calza dentro del error**: mover algo 80 cm con una
medida de ±1 m no es una mejora.

## 3. Calza la satelital

1. `rejilla.py` sobre la imagen original. Las miniaturas del chat pueden venir reducidas.
2. Anota 10 a 20 esquinas que conozcas en metros (huellas de OSM o de la base), repartidas por **toda**
   la zona y a ras de suelo. Incluye vecinos: rodear lo que mides vale más que amontonar puntos dentro.
3. `calzar.py control.json zona.json calce.json`.

Con error de validación hasta 1,5 m se puede trabajar; sobre 2,5 m revisa los puntos marcados antes de
seguir. Con dos imágenes del mismo lugar, calza ambas: la de más detalle para medir y la otra para
contrastar sombras y copas.

## 4. Mide y mira

Marca polígonos, líneas y copas en `rasgos.json`, corre `medir.py` y **abre la superposición**. Es el
control que más errores atrapa: ahí se ve si un edificio de la base está dibujado sobre palmeras.

Los techos altos aparecen corridos respecto de su base. Mide el pie del muro o corrige; está en
[topografia.md](references/topografia.md#techos-corridos).

## 5. Presenta el plan si hay decisiones

Si el pedido es amplio o hay dudas, muestra un plano con lo que cambia y una lista corta: qué está mal,
qué agregas, qué va a ojo y qué necesitas que confirmen. Pregunta solo lo que las fotos no responden.
Si el pedido es claro, sigue.

## 6. Decide dónde vive cada cosa

| Qué | Dónde | Por qué |
| --- | --- | --- |
| Huella, pisos, altura, `roof_style` | `buildings`, por SQL | Dato editable; lo usan rutas y pines |
| Zona con nombre: patio, jardín, pasaje | `areas` | Resuelve dónde cae un pin y entra en rutas |
| Árbol, reja, banca, cubierta, pavimento | `outdoor_elements` | Decoración: como área sería un destino |
| Frontis, volúmenes, azotea | `streetFacades.ts` o un archivo como `libraryFacades.ts` | Es un modelo, como un icono; no lleva coordenadas |

Si el edificio ya está bien en la base, un frontis no necesita SQL. Formato del plan, tipos y reglas:
[references/datos-y-sql.md](references/datos-y-sql.md). Cómo modelar:
[references/fachadas.md](references/fachadas.md).

## 7. Genera el SQL

```bash
python .../plan_a_sql.py plan.json "$TMP/zona.json" --solo-revisar
python .../plan_a_sql.py plan.json "$TMP/zona.json" supabase/seed/<facultad>_<que>
```

Con errores no escribe nada. Lee cada aviso y resuélvelo o explícalo. El SQL lo aplica **el usuario** en
el SQL Editor: dile qué cambia en datos reales, que el aviso de «operación destructiva» es normal por los
`drop … if exists` y `delete`, y no des por aplicado lo que no comprobaste leyendo la base.

## 8. Modela

Empieza por lo que hace reconocible al edificio desde la calle: el muro cortina, el portón rojo, los
arcos. Después el ritmo de vanos y al final el detalle. Clean no es vacío: es que cada pieza se entienda.

Mira siempre un caso parecido ya hecho antes de escribir uno nuevo.

## 9. Compruébalo en la app

Mira cada fachada de frente, el conjunto desde arriba, de noche y con un piso elegido. El guion para
abrir la app, mover la cámara y comparar rutas está en [references/verificar.md](references/verificar.md).
Si el usuario pidió no usar el navegador, entrégale qué mirar y dilo.

Prueba también lo que no se ve: las rutas entre pines no deben cruzar edificios ni alargarse sin razón.

## 10. Cierra

- Actualiza la documentación que indica `CLAUDE.md`. Migración nueva solo si cambia el esquema, junto con
  `baseline.sql` y la referencia.
- `npm run typecheck`, `npx vitest run` y `npx eslint src`.
- Commit y push solo si los piden, sin atribución a una IA.
- Informa por separado lo **medido** (con su error), lo **contado** en fotos y lo puesto **a ojo**.

## Trampas que ya nos costaron

- **Un edificio, varias alturas.** Una huella en L puede ser una casona de tres pisos con una torre
  detrás. Usa `tiers`; si no, sale un bloque parejo.
- **Pisos internos ≠ altura exterior.** Un «6° piso» con subterráneos o losas compactas (como Ejército 233)
  puede quedar a ~12 m sobre la calle, a ras de una casona de 3 pisos. Contrasta contra los edificios vecinos
  en Google Maps 3D o fotos aéreas antes de multiplicar `pisos × 3,8 m`.
- **Un frontis, dos edificios.** Dos facultades pueden compartir fachada: usa `part` y dibújala una vez.
- **Medianeras ciegas con techo inclinado.** `StreetFacade` acepta `roof` y `roofCap`, y `facade.ts` arma
  `mansard` e `hip` también cuando `blind: true`; no agregues losas de techo flotando a mano.
- **La cubierta no es un techo, y `canopy` necesita patas.** `canopy` levanta pilares desde `base_m` hasta
  `height_m`: si pones `base_m > 0` queda flotando sin columnas. Usa `base_m = 0` (o la cota real de apoyo).
- **`planter` siempre pinta pasto arriba.** Para pilares, columnas exentas, mesas o cubiertas usa `slab` con
  su color real; deja `planter` solo para jardineras con vegetación.
- **Pórticos abiertos vs cajas cerradas.** Si un pabellón tiene mitad cerrada y mitad abierta con columnas y
  vigas (como Sala Federación FACSYO), traza el `building` solo en la mitad cerrada y arma el pórtico con
  `outdoor_elements` (`slab` de losa + columnas + `wall` de vigas) para que se vea a través.
- **Lo suavizado desaparece.** Una fuente GeoJSON con piezas finas necesita `tolerance: 0`.
- **Los nombres se pintan encima de los volúmenes.** `labelOcclusion.ts` oculta los tapados; revisa que
  uno nuevo no quede escrito sobre una fachada ajena.
- **Atenuar significa «por vencer».** Para bajar el ruido se quita (`pinDetail.ts`), no se desvanece.
- **`polygon: null` significa «sin trazar».** No inventes un perímetro para poder seguir.
- **No copies la satelital al repo** ni la uses como textura: tiene dueño. Se mide sobre ella y ya.
