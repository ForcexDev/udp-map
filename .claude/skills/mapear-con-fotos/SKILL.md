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

Si el usuario pide directamente «mapea en 2D y 3D la facultad X» **sin adjuntar fotos**, busca tú mismo
las referencias completas antes de medir: Google Maps (satélite z=20, vista globo 3D inclinada en los 4
rumbos y Street View) y fotos oficiales HD en `*.udp.cl` / UDP Virtual siguiendo
[references/portadas-y-galerias.md](references/portadas-y-galerias.md). El resultado completo cubre:
perímetro escuadrado y sin solapes, edificios con metadatos completos (`color`, `short_name`, `roof_style`),
áreas exteriores con nombres breves, elementos exteriores dentro del presupuesto 3D, frontis 3D en
`STREET_FACADES`, portada/galería HD real (si existen fotos reales), SQL reversible y verificación visual.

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

Si la facultad comparte manzana con otras (p. ej. `salud,filosofia,clinica-psicologica`,
`educacion,comunicacion,medicina-salud` o `comercio,aulario,cdc,auditoria,dti,deportes`), pásalas
**todas juntas** separadas por coma. Así `plan_a_sql.py` detecta solapes entre facultades vecinas,
uniones en T desfasadas y edificios que invaden otro recinto.

Imprime todo en metros. Fíjate en lo que falta, en nombres de relleno («Edificio»), `color: null`,
`short_name` vacío y en si la base ya calza con OSM. **No corrijas una huella que ya calza dentro del
error**: mover algo 80 cm con una medida de ±1 m no es una mejora (salvo snap topológico en uniones en T
entre facultades vecinas).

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

- **Escuadra a los ejes reales de la manzana:** usa el acimut real de la cuadra sobre Google Maps
  satélite (z=20) para que perímetros y edificios queden ortogonales; nunca dejes diagonales al ojo que
  encierren patios ajenos ni giros de 4–6° respecto a los vecinos.
- **Comparte vértices exactos en medianeras y uniones en T:** el borde predial de cada facultad
  (`faculty-perimeter-line-mapped`) permanece visible incluso al acercarse (`z >= 17,25`). Cualquier
  solape o brecha de 30–60 cm entre facultades pegadas se delata como doble línea roja o cuña chueca.
  Incluye los vértices en T en el polígono del vecino para lograr **`0,00 m²` de solape inter-facultad**.
- **Protege las caras con fachada 3D:** si corriges un edificio que ya está registrado en
  `STREET_FACADES`, deja fija la cara de calle modelada (o verifica `streetEdge()` en
  [fachadas.md](references/fachadas.md#proteger-fachadas-al-retrazar)) para no desplazar ni voltear su
  frontis 3D.

Los techos altos aparecen corridos respecto de su base. Mide el pie del muro o corrige; está en
[topografia.md](references/topografia.md#techos-corridos).

## 5. Presenta el plan si hay decisiones

Si el pedido es amplio o hay dudas, muestra un plano con lo que cambia y una lista corta: qué está mal,
qué agregas, qué va a ojo y qué necesitas que confirmen. Pregunta solo lo que las fotos no responden.
Si el pedido es claro, sigue.

## 6. Decide dónde vive cada cosa

| Qué | Dónde | Por qué |
| --- | --- | --- |
| Perímetro y centroide de facultad | `faculties` (`polygon`, `lat`, `lng`) | Delimita el recinto en 2D a todos los zooms y asigna facultad a pines |
| Huella, pisos, altura, `color`, `short_name`, `roof_style` | `buildings`, por SQL | Dato editable; lo usan rutas, pines, `/admin/mapeo` y 3D |
| Zona con nombre: patio, jardín, pasaje | `areas` | Resuelve dónde cae un pin y entra en rutas |
| Árbol, reja, banca, cubierta, pavimento | `outdoor_elements` | Decoración: como área sería un destino |
| Frontis, volúmenes, azotea | `streetFacades.ts` o un archivo como `libraryFacades.ts` | Es un modelo, como un icono; no lleva coordenadas |
| Portadas y galerías HD | `public/places/*.jpg` + `faculties.image` / `place_photos` | Fotos reales por facultad/edificio/área sin inflar el precache PWA |

Reglas de metadatos y apariencia:

- **Colores 2D vs 3D:** el mapa público 2D usa una paleta arquitectónica unificada (`mappingLayers.ts`)
  independiente de `buildings.color`, pero `buildings.color` **nunca debe quedar `NULL`** (cae a rojo
  por defecto en `/admin/mapeo` y respaldo 3D) ni en tonos neón: asigna siempre un tono piedra/pizarra
  sobrio (`#646E7A`–`#B5ADA0`). Deja `areas.color = null` salvo motivo explícito para respetar `courtyard`
  travertino vs `green` salvia.
- **Nombres breves y coherentes:** define siempre `short_name`, `roof_style` y `aliases`. Mantén nombres
  cortos en áreas exteriores (`≤ 22` caracteres, p. ej. `Antejardín DTI`) para que no se desborden en
  móvil (`390 px`) ni choquen con el selector de pisos.
- **IDs estables:** no borres ni renombres el `id` de un edificio que ya tiene fachada en `STREET_FACADES`
  o pines enlazados (incluidos los creados con «Pisos rápidos» como BNP/FCSH); actualiza sus metadatos o
  su huella conservando el `id`.

Si el edificio ya está bien en la base, un frontis no necesita SQL. Formato del plan, tipos y reglas:
[references/datos-y-sql.md](references/datos-y-sql.md). Cómo modelar y presupuestos de rendimiento:
[references/fachadas.md](references/fachadas.md). Portadas y galerías HD (`udp.cl`, UDP Virtual, `place_photos`):
[references/portadas-y-galerias.md](references/portadas-y-galerias.md).

## 7. Genera el SQL

```bash
python .../plan_a_sql.py plan.json "$TMP/zona.json" --solo-revisar
python .../plan_a_sql.py plan.json "$TMP/zona.json" supabase/seed/<facultad>_<que>
```

Con errores no escribe nada. `plan_a_sql.py` revisa validez geométrica, solapes intra e inter-facultad
(si cargaste las vecinas en `zona.json`), edificios fuera de perímetro, metadatos faltantes (`color`,
`short_name`, `roof_style`), nombres de área largos y presupuesto estimado de prismas exteriores. Lee cada
aviso y resuélvelo o explícalo.

Si corriges una manzana que ya tiene seed base (`supabase/seed/manzana_*.sql`, `fotos_facultades_y_areas.sql`),
**sincroniza también esos seeds** en el mismo cambio para no dejar dos versiones distintas en el repo.

El SQL lo aplica **el usuario** en el SQL Editor (salvo que pida explícitamente aplicarlo por MCP): dile
qué cambia en datos reales, que el aviso de «operación destructiva» es normal por los `drop … if exists`
y `delete`, y no des por aplicado lo que no comprobaste leyendo la base.

## 8. Modela

Empieza por lo que hace reconocible al edificio desde la calle: el muro cortina, el portón rojo, los
arcos. Después el ritmo de vanos y al final el detalle. Clean no es vacío: es que cada pieza se entienda.

Cuida el **rendimiento 3D en móvil**: cada fachada nueva y cada `outdoor_element` se cargan con
`tolerance: 0` en todas las facultades renderizadas. Respeta el presupuesto de prismas (fachadas y
árboles/rejas) en [references/fachadas.md](references/fachadas.md#presupuesto-y-rendimiento) y recuerda
que la cámara pública se limita a `maxZoom = 20,5` y `maxPitch3d = 60°`.

Mira siempre un caso parecido ya hecho antes de escribir uno nuevo.

## 9. Compruébalo en la app

Mira la zona en **móvil claro (`390×844`)** y **escritorio oscuro (`1440×900`)**, en 2D y 3D:

- **2D (`z = 15,2 · 16,3 · 17,2 · 17,5`):** nombres de facultad legibles sin solaparse, borde predial
  terracota limpio sin doble línea ni diagonales entre facultades vecinas, paleta uniforme sin edificios
  invisibles y etiquetas de áreas sin desbordar.
- **3D (`pitch` 45–55° y tope `60°`):** cada fachada de frente, conjunto aéreo, noche, con un piso
  elegido (`setActiveFloor(1)`) y vuelta a `null`, sin que el borde predial 2D pise fachadas ni losas.
- **Rendimiento y consola:** revisa conteo de prismas, fluidez al rotar/inclinar y `0` errores de consola.

El guion completo para abrir la app, mover la cámara y comparar rutas está en
[references/verificar.md](references/verificar.md). Si el usuario pidió no usar el navegador, entrégale
qué mirar y dilo.

Prueba también lo que no se ve: las rutas entre pines no deben cruzar edificios ni alargarse sin razón.

## 10. Cierra

- Actualiza la documentación que indica `CLAUDE.md`. Migración nueva solo si cambia el esquema, junto con
  `baseline.sql` y la referencia. Si tocas `src/` o `supabase/`, añade un punto en lenguaje simple para
  estudiantes en `docs/CHANGELOG.md` y verifica la versión en `package.json` (`0.9.x-alpha`, con hook
  `.githooks/pre-commit`).
- `npm run typecheck`, `npx vitest run` y `npx oxlint src` (y `npm run build` si tocas código).
- Commit y push solo si los piden, sin atribución a una IA.
- Informa por separado lo **medido** (con su error), lo **contado** en fotos y lo puesto **a ojo**.

## Trampas que ya nos costaron

- **Diagonales y uniones en T entre facultades vecinas.** Como el borde predial sigue visible al acercarse
  (`z >= 17,25`), una diagonal que encierre terreno vecino (como los `175 m²` en Salud NW) o un borde que
  salte un vértice en T (`0,3–0,6 m`, solapes de `6–8 m²` en Aulario/DTI/Deportes) se nota de inmediato.
  Escuadra siempre a los ejes reales de la manzana y comparte el vértice exacto entre recintos vecinos.
- **Retrazar una huella rompe un frontis 3D si gira o parte su cara de calle.** `STREET_FACADES` busca el
  lado con `streetEdge(ring, bearing, outward)`: antes de cambiar una huella ya modelada, comprueba que
  el rumbo y largo de cada cara modelada sigan intactos (o deja fija la cara de calle al corregir fondos).
- **«Pisos rápidos» deja `color = NULL` y bloque sin dividir.** En BNP y FCSH eso provocó un bloque rojo
  sin metadatos. Nunca borres su `id` si ya impulsa `*Facades.ts` o pines: limpia `color`, `short_name` y
  `roof_style`, y registra el modelado interior detallado en `docs/ROADMAP.md`.
- **MapLibre `text-field` y expresiones *composite*.** En MapLibre GL JS, `step(['zoom'], ...)` dentro de
  `layout.text-field` evalúa `Math.floor(zoom)` (usa enteros exactos como `17`, `18`, `19`) y cualquier
  `interpolate(['zoom'], ...)` en `paint` que incluya `['get', ...]` se estira al zoom entero siguiente
  (usa expresiones puras de cámara o subcapas filtradas).
- **Presupuesto de `tree`, `palm` y `fence` en `outdoor_elements`.** Aunque están optimizados (`tree` ~16
  prismas + 16 sombras, `palm` ~33 prismas, `fence` un barrote cada `55 cm`), se cargan todos juntos en
  `outdoor-solid` con `tolerance: 0`. No siembres árboles de relleno en la vereda pública ni decenas de
  árboles duplicados donde un `lawn` o `planter` describe mejor un macizo verde.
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
