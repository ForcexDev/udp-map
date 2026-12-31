# Repositorio y funcionamiento de la aplicación

Referencia para ubicar responsabilidades, rutas y fuentes de datos. Las
convenciones de trabajo están en [desarrollo](../guias/desarrollo.md), el
contrato SQL en [base de datos](base-de-datos.md) y los motivos en
[arquitectura](../decisiones/arquitectura.md). No es un censo de cada archivo.

## Arranque y rutas

[`src/app/main.tsx`](../../src/app/main.tsx) prepara React, router, QueryClient,
Google y autenticación. `App` monta sincronización del catálogo y del dispositivo
push por encima de las rutas; `Layout` organiza navegación pública y modales.
`UpdatePrompt` y `ReleaseNotesModal` (alimentado con `__CHANGELOG__` desde
`docs/CHANGELOG.md` y accesible también desde Ajustes → Ayuda) viven fuera de
las pantallas. `features/map/useUserLocation.ts` encapsula el seguimiento GPS y
la brújula con cola de llamadas concurrentes y recuperación ante errores.

| Ruta                | Responsable y acceso de interfaz                           |
| ------------------- | ---------------------------------------------------------- |
| `/`, desconocidas   | Redirigen a `/mapa`                                        |
| `/mapa`             | `MapPage` y `MapView`                                      |
| `/mapa/tutorial`    | `MapTutorialPage`: práctica guiada, fuera de `Layout`      |
| `/eventos`          | `EventsPage`, agenda y RSVP                                |
| `/foro`             | `ForumPage` e hilos                                        |
| `/perfil`           | `profile/pages/ProfilePage`                                |
| `/moderacion`       | `LegacyModerationRedirect` conserva `?report=` al reenviar |
| `/admin`            | `AdminLayout` y `DashboardPanel` (pestañas Estado y Actividad) |
| `/admin/moderacion` | `ReportsPanel` (Revisión), solicitudes de eliminación y avisos del equipo              |
| `/admin/usuarios`   | `UsersPanel` y capacidades                                 |
| `/admin/contenido`  | `ContentPanel` (pestañas Pines y Facultades)               |
| `/admin/facultades` | Redirige a `/admin/contenido?tab=facultades`               |
| `/admin/difusion`   | `BroadcastPanel`                                           |
| `/admin/actividad`  | Redirige a `/admin?tab=actividad`                          |
| `/admin/mapeo`      | `MappingPage`                                              |
| `/admin/ajustes`    | `SettingsPanel`                                            |

`AdminLayout` espera `authStore.loading` antes de comprobar rol; de otro modo
puede redirigir antes de conocerlo. Solo admite `admin`. Dar `mapping` o
`reports` a un moderador en SQL no le abre este panel. La separación entre
interfaz, RLS y RPC está en [roles](base-de-datos.md#roles-y-capacidades).
`ADMIN_SECTIONS` declara la navegación del panel; una ruta nueva también necesita
su entrada en `App`. Mapeo se presenta como herramienta de escritorio.

## Fuentes y estado compartido

| Pieza                                              | Responsabilidad                                              |
| -------------------------------------------------- | ------------------------------------------------------------ |
| `shared/lib/supabase.ts`                           | Cliente o `null` según URL y clave pública                   |
| `shared/lib/queryClient.ts`                        | Caché remota compartida                                      |
| `shared/lib/i18n.ts` y `shared/utils/localized.ts` | Catálogos ES/EN y elección de textos                         |
| `shared/lib/useReducedMotion.ts`                   | Preferencia reactiva de reducir movimiento                   |
| `shared/lib/useLingeringValue.ts`                  | Mantiene montada una ficha mientras anima su salida          |
| `shared/stores/uiStore.ts`                         | Selección, modales, planta, orientación y vista 2D/3D        |
| `shared/stores/navigationStore.ts`                 | Estado global de «Cómo llegar» Pin-a-Pin (`idle`/`planning`/`picking-endpoint`/`active`) |
| `filterStore`                                      | Filtros de contenido; no es autorización                     |
| `sidebarStore`                                     | Apertura y sección de la barra lateral                       |
| `shared/data/campusData.ts`                        | Semilla del catálogo activo                                  |
| `facultyStore` y `useFaculties`                    | Catálogo vivo, suscripción y geometría de facultades         |
| `mappingCache`                                     | Instantánea síncrona del interior para consumidores no React |
| `shared/types/database.ts`                         | Tipos manuales de lo consultado por el cliente               |

`publishFaculties` ignora listas vacías y reemplaza el contenido de `FACULTIES`
con `splice`: quienes conservan esa referencia ven el catálogo nuevo. Las listas
React usan `useFaculties()` para reaccionar a la versión. `facultyIdAt` usa
perímetros y desempata solapes por cercanía a la chincheta; no deduce una facultad
por texto de sala o dirección.

Los perímetros operativos vienen de `faculties.polygon`. `null` significa sin
trazar: no contorno, no asignación geométrica ni editor interior habilitado.
El catálogo y el seed no fabrican geometrías. Restos históricos no son una
segunda fuente activa.

## Directorio de direcciones

`features/map/MapSearch.tsx` sirve al mapa y a Lugares. `placeSearch.ts` combina
el catálogo activo de facultades, los edificios y `shared/data/udpAddresses.ts`.
Lugares limita la lista a fichas activas agrupadas por sede y permite copiar
la dirección encontrada. Las direcciones con `parent` llevan a una sola ficha
de su facultad. En empate se prefiere la principal. El mapa suma salas con `roomSearch.ts` y lugares
por título. Para buscar anexos como `V432-SE` se admite la calle expandida
cuando coincide con la facultad del edificio. La navegación usa su propia huella. Los códigos de búsqueda no crean salas,
no asignan facultad a pines y no modifican perímetros. La consulta se filtra
localmente y la selección permanece en UDP Map.

El directorio incluye las 27 direcciones del plano de la
[Guía UDP 2026, págs. 44–45](https://estudiantes.udp.cl/cms/wp-content/uploads/2026/01/77272-GUIA-DEL-ESTUDIANTE-UDP-PLIEGOS_compressed.pdf#page=24),
complementadas con la verificación de terreno: Ejército 306 (Aulario 2 UDP /
Massi-Lab, esquina Grajales 1760), Ejército 326 (Aulario 1 UDP), Ejército 412
(fachada patrimonial de Casa Central), Manuel Rodríguez Sur 278 (Salas de
Estudio Subterráneas), Manuel Rodríguez Sur 333
([Admisión](https://admision.udp.cl/contactanos/) y Oficina DTI), Grajales 1746
(Centro de Desarrollo Cognitivo, ficha `cdc`), Grajales 1736 (Escuela de
Auditoría · Sede Centro FAE, ficha `auditoria`), Grajales 1775 (Clínica
Psicológica UDP, ficha `clinica-psicologica`) y Grajales 1898 (Decanato y
Posgrado Psicología, ficha `decanato-psicologia`), estas últimas cuatro
indexadas como sedes con perímetro 2D propio. Cada ficha registra sus accesos
secundarios reales (`access.secondary`) para que el buscador y Lugares
encuentren la facultad por cualquiera de sus calles (Biblioteca por Vergara 324
y Ejército 333; Salud por Manuel Rodríguez Sur 253, Ejército 278 y Grajales
1727; Medicina y Salud por Ejército 233 y 219;
[Ingeniería](https://ingenieriayciencias.udp.cl/facultad/infraestructura/) por
Ejército 441 y Vergara 432; Aulario 2 por Ejército 306 y Grajales 1760; FAE por
Av. Santa Clara 797 y La Rinconada 4750; FAAD por República 180 y Salvador
Sanfuentes 2221), mientras la cabecera de `FacultyDetail` muestra solo la
dirección principal limpia. Revisar estas fuentes al renovar la guía.

La dirección principal abre la ficha existente. Para las demás se busca una
única huella por dirección o código exacto, respetando la facultad cuando se
conoce. Si falta o es ambigua, se puede copiar la calle y el número.
Los alias de alas en Ejército 278 permiten encontrar la dirección común.
La pertenencia de las salas sigue dependiendo del mapeo interior.

## Mapa, selección y plantas

`MapPage` orquesta búsqueda, ubicación, orientación, colocación y ficha.
Las categorías de `shared/data/campusData.ts` comparten un trazado SVG de
24 × 24 entre Nuevo pin, Filtros y el mapa. `shared/utils/pinMarker.ts`
(re-exportado en `map/pinMarker.ts`) genera el SVG y los códigos cortos del
marcador sin acoplar `wayfinding` con `map`. `styles/index.css` deja los pines
circulares uniformes en 24 px
(símbolo par de 16 px, para evitar el desvío de subpíxel al alejar el zoom)
antes de aplicar la escala del zoom (`pinScaleForZoom`, hasta 28 px desde zoom 19).
Sala usa un birrete, Biblioteca una estantería con libros (solo como Lugar), Estudio un libro y Ayudantía una persona frente a una pizarra.
`map/pinMarker.test.ts` comprueba las siluetas y su centrado.

`MapView` mantiene MapLibre, marcadores DOM, ruta y capas. `mapConfig` registra el
worker externo de MapLibre (`maplibre-gl/dist/maplibre-gl-worker.mjs?url` vía
`maplibregl.setWorkerUrl(...)` para dev, build y PWA) y concentra
los parámetros ajustables de cámara (`MAP_CAMERA`: `defaultZoom: 16.3`,
`maxZoom: 20.5`, `defaultPitch3d: 45`, `maxPitch3d: 60` — respetados también por
`PracticeMap`, mientras `devUnlockMap` solo amplía `maxZoom` a `22` para admin sin
restringir `MappingCanvas`), contexto interior (`MAP_INDOOR`) y jerarquía de
etiquetas (`MAP_LABELS`). Además reduce las etiquetas del estilo base
(`shrinkBaseMapLabels`, partiendo siempre del tamaño original), mantiene sólidas
las extrusiones OSM de ciudad al mirar de lejos y las atenúa solo al acercarse
mucho (`zoom ≥ 16.3 → 17.3`), y define la apariencia; `campusBoundary` limita el
área y publica límites. Desbloquearla es una herramienta de administrador, no un
permiso de escritura sobre datos.

El control de plantas se adapta al modo: **2D es el modo principal**, con
`FloorSelector.tsx` (columna vertical a la derecha en orden físico de ascensor
con ventanilla animada `.floor-roll-*`) y selector de pisos inline en la
cabecera de `FacultyDetail.tsx` (`Todo · P1 · P2… · S1 · S2…`, sincronizado con
`uiStore` y ordenado con `compareHorizontalFloor` —pisos positivos primero y
luego subterráneos bajando—, igual que `IndoorTopBar` e `IndoorFields`, para
cambiar de piso sin cerrar la ficha). En `FacultyDetail` y en clics sin pin
enlazado sobre el mapa se excluyen los núcleos verticales (`isCoreKind`:
`stairs` y `elevator`) de la fila de sub-lugares y del foco de área —manteniendo
áreas exteriores reales como `Patio`— para no tratar escaleras o ascensores como
recintos donde listar publicaciones. En 2D, al elegir planta se resaltan los edificios que llegan a
ella y se atenúan tanto los que no llegan como las áreas exteriores (`Patio`,
que actúan como planta 1). Al activar `3D` por primera vez
(`udpmap.beta3dNotice.v2`), `Beta3dNotice.tsx` muestra una tarjeta editorial del
mismo tamaño y estilo que `UpdatePrompt` explicando que la vista 3D está en
pruebas (sin etiqueta `Beta` en el botón `3D`). Al entrar en una facultad en 3D (`compact3dHud`),
`IndoorTopBar.tsx` reemplaza búsqueda, campana y menú por una sola barra
superior con el color del edificio enfocado, se oculta el selector de sede y al
tocar un edificio se abre `FacultyDetail` en vista baja (`peek`, arrastrable)
manteniendo `IndoorTopBar` visible arriba.

Qué pines se muestran a cada distancia lo decide `pinDetail.ts` (con bloque
configurable `PIN_LOD_ZOOM`, `PIN_LOD_HYSTERESIS` y `PIN_LOD_CATEGORIES`,
compartido entre 2D y 3D mediante `updateMapLodZoom`/`useMapLodState` en
`shared/lib/mapInstance.ts`), dependiendo del zoom y no de `activeFacultyId`
para evitar apagones cuando el centro cae en la calle o al mirar facultades
vecinas:

- **Tier 0 (siempre)**: eventos (`type === 'event'`) y pines callejeros fuera de
  facultades (`faculty_id === null`, categorías no interiores, controlado por
  `PIN_LOD_ZOOM.street: 0`).
- **Tier 1 (`≥ 15.2`, histéresis `0.3`, activo al default `16.3`)**: hitos de
  campus (`entrada`, `casino`, `biblioteca`, `deporte`).
- **Tier 2 (`≥ 17.0`)**: servicios de facultad e incidencias (`comida`,
  `bicicletero`, `ping-pong`, `easter-egg`, `incidencia`, `food-truck` en
  facultad, `otro` lugar y pines ancla legacy solo en facultades sin perímetro).
- **Tier 3 (`≥ 17.5`)**: circulación/accesibilidad (`rampa`, `escalera`,
  `ascensor` — visibles incluso en «Todo» si son exteriores o cubren planta baja),
  utilidades finas (`computacion`, `microondas`, `agua`, `impresora`, `enchufe`),
  baños exteriores y reportes locales (`sala-libre`, `ayudantia`, `estudio`,
  `objeto-perdido`, `objeto-encontrado`, `otro` reporte, `silencio`).
- **Tier 4 (`≥ 18.0` o planta activa)**: `sala` y `bano` interiores. En
  facultades con ≥ 2 plantas (`multiFloorFacultyIds`, igual que `FloorSelector`)
  esperan a elegir planta en «Todo»; elegir cualquier planta (`activeFloor !== null`)
  desbloquea de inmediato los Tiers 2–4 de esa facultad recortados a ese piso.

El pin elegido, un filtro puesto, colocar/reubicar un pin o planificar/elegir
extremos en «Cómo llegar» muestran todos los pines aplicables (también los
elevados en `IndoorScene` durante `planning` 3D). `HIDDEN_BASE_POI_CLASSES`
quita del mapa base basureros, estacionamientos, oficinas y similares.

La regla compartida vive en `floorVisibility.ts`:

- Sin planta o facultad activa, los pines no se recortan por planta.
- Una planta activa afecta solo a su facultad. Los pines de otras facultades
  conservan su visibilidad.
- Un pin con `floor: null` es exterior: cuenta como suelo y se ve con planta 1,
  no en plantas superiores de esa facultad.
- Un pin multipiso (`floor`..`floor_to`, p. ej. `-2` a `-1` o `1` a `5`) cubre
  todas las plantas de su rango (saltando el inexistente `0`), aparece una sola
  vez en «Todo» y en `IndoorScene` se ubica en la planta activa del rango. Los
  marcadores circulares en el mapa no llevan pastilla de piso en la esquina: el
  piso o rango se consulta dentro de la ficha, buscador y rutas.
  `normalizeFloorRange`, `pinCoversFloor`, `floorRangesOverlap`,
  `preferredPinFloor` y `formatFloorRange` centralizan esta regla.
- Las áreas exteriores se ven en todas las plantas. Sin planta activa, el
  interior muestra la planta por defecto de cada edificio; no apila todas.

`outdoorLayers` pinta los elementos exteriores (`outdoor_elements`) desde zoom
17: su planta en 2D y sus volúmenes en 3D (en modo 2D omite calcular volúmenes
3D y sombras, y solo recalcula al cambiar de facultad cuando hay una planta
distinta a P1 activa). `outdoorShapes` convierte cada uno en piezas compactas;
la base guarda «una palmera de 9 m aquí», no su dibujo. La cubierta es un
entramado para no tapar el patio de debajo. Con otra planta activa se retiran
los de esa facultad. Todavía no se editan desde `/admin/mapeo`, y en modo demo
no hay ninguno.

`labelOcclusion.ts` oculta en «Todo» 3D los nombres que quedan detrás de otro
edificio: MapLibre los pintaría encima de la fachada.

`shadows.ts` define sol, cielo y sombras. MapLibre no proyecta sombras: se
calculan como polígonos de suelo en una sola capa `fill-extrusion`, cuya opacidad
es de capa y por eso no se oscurecen al cruzarse. Los edificios de OSM no
proyectan. Las fuentes con piezas finas (`outdoor-flat`, `outdoor-solid`) usan
`tolerance: 0`; `outdoor-shadow` conserva la simplificación por defecto.

`mappingLayers` representa edificios, áreas y etiquetas con las reglas
compartidas. El clic abre la ficha común `FacultyDetail` con `placeFocus`,
no un panel `PlaceLabel` separado. Los marcadores de sala con código son
píldoras generadas con `shortRoomCode`. La infraestructura fija tiene tratamiento
de tamaño; no se desvanece por ser permanente.

`pinScaleForZoom` limita el tamaño mínimo y crece con el zoom. No hay clustering,
niveles de detalle completos ni abanico resueltos. El renderKey evita recrear
SVG por cada revalidación; las reglas de `opacity`, clases y resize están en
[CLAUDE.md](../../CLAUDE.md#reglas-del-mapa-que-no-hay-que-perder).

### Cambios de estilo y prioridad de interacción

Cambiar estilo con `setStyle` elimina capas y fuentes personalizadas.
`MapView` las reconstruye al cargar el estilo y aumenta `styleEpoch` después
de crearlas: los efectos de ruta e interior dependen de esa época para reponer
sus datos aunque las propiedades React no hayan cambiado.
Los marcadores separados del DOM también se vuelven a adjuntar.

El catálogo puede llegar antes de que el estilo esté listo.
`refreshFacultyPerimeters` se ejecuta si ya lo está; si no, se encola en `idle`
y comprueba que la instancia siga viva. Descartar aquel aviso dejaba el mapa
con perímetros diferentes según cómo se había abierto.

`sanitizeBaseMapStyle` protege además los filtros numéricos nulos del estilo
base y excluye en `poi_r1`/`poi_r7`/`poi_r20` las clases de POI que chocan con
los datos propios (`HIDDEN_BASE_POI_CLASSES`: `college`, `university`,
`art_gallery`, `museum` y `library`). Sobre esas mismas tres capas,
`facultyLayers` (`poiPerimeterExclusionFilter` + `syncPoiExclusions`) oculta
también cualquier POI puntual de OpenStreetMap que caiga dentro de un perímetro
trazado de facultad (como cafeterías internas, oficinas o asociaciones dentro del
campus), manteniendo intactos paraderos (`poi_transit`), comercios y demás
referencias del barrio fuera de los perímetros.

`faculty-perimeter-fill` conserva opacidad cero como blanco de clic: no elimines
esa capa por no verla. `faculty-perimeter-tint` / `faculty-perimeter-tint-mapped`
aportan el tinte sutil por tema, `faculty-perimeter-line` /
`faculty-perimeter-line-mapped` dibujan el contorno predial y
`faculty-perimeter-labels` / `faculty-perimeter-labels-multi` nombran cada
facultad con polígono derivando su centro visual (`polygonVisualCenter`), siglas compactas (`short_name` cuando el
lote supera la densidad `compactLabelDensityThreshold` o es compacto `< 750 m²`) y `symbol-sort-key` por
área desde `FACULTIES` (`facultyLabelsGeoJSON`, sin índice paralelo), con
`text-anchor: 'center'` fijo para que los nombres no salten ni se desplacen fuera de su cuadra al panear.
`raiseFacultyLabels` mantiene los contornos prediales sobre huellas y áreas 2D
(debajo de extrusiones 3D) y las etiquetas de facultad por encima de edificios,
áreas y extrusiones 3D (bajo la máscara de límite, con complejos multi-edificio
sobre sedes de 0–1 edificio). `setMappedFacultiesStyle` separa por filtro
disjunto las subcapas para usar expresiones puras de cámara (`interpolate` sin
`get`, evitando el estirado a zooms enteros de MapLibre) según `MAP_LABELS` y
conteo estructural de edificios: en todas las facultades mapeadas el tinte
suaviza en `15.8→16.4` hacia un suelo predial muy sutil (`mappedTintCloseFactor`)
y el contorno suaviza en `16.65→17.25` hacia un borde predial persistente
(`mappedLineCloseFactor`, sin desaparecer) que delimita cada facultad en 2D; en
complejos multi-edificio (`≥ 2`), la etiqueta de facultad hace relevo hacia los
edificios en `16.65→16.95` y se apaga por `maxzoom: 17` sin caja de colisión
fantasma, mientras que las sedes de `0` o `1` edificio conservan su etiqueta de
facultad y transicionan su color/tamaño en `16.8→17.2` hacia la tipografía de
edificios (expandiendo su sigla compacta al nombre completo en entero `18`). En
el mapeo interior 2D, `mapping-buildings-fill`/`line` usan una paleta
arquitectónica unificada por tema (`normal` piedra `#E2D9CE`/pizarra `#2E3545`,
`highlighted` en planta activa y `dimmed` atenuado) desacoplada de
`buildings.color` (que se conserva para 3D y `/admin/mapeo`), y las áreas
exteriores distinguen patios pavimentados (`courtyard`, travertino/pizarra) de
áreas verdes (`green`, salvia/bosque) salvo color manual.
`mapping-buildings-label` entra desde `17.0` (`17.0→17.25` puro de cámara,
atenuado por planta vía `text-color`, nombre completo en entero `19`,
`text-allow-overlap: false`, prioridad por área y suprimido en sedes de 1
edificio o bloques ocluidos) y `mapping-areas-label` desde `17.3` (`17.3→17.6`
puro de cámara para áreas exteriores y salas del piso activo, salas de planta
por defecto en `18` y núcleos en `19`, filtrando `Sin definir`/`corridor`/`service`).
`syncBuildingLayers` retira las capas de edificios de facultades que ya no tienen
perímetro y actualiza los filtros del catálogo vigente; solo añadir capas dejaría
trazos antiguos visibles.

El contexto interior usa histéresis: entra desde zoom 16.6, sale por debajo
de 16.3 y tolera hasta 5 m fuera del perímetro antes de abandonar la facultad.
Al entrar arranca en `Todo` (`activeFloor: null`) para mostrar los edificios
completos en 3D, salvo si hay un pin seleccionado con planta propia en esa
facultad. Así evita cambiar de planta repetidamente al rozar el borde o el umbral.
No cambia contexto durante colocación o traslado de pin y no activa una facultad
sin plantas disponibles.

El clic se resuelve en un único manejador: pin DOM, área, edificio, perímetro
y finalmente deselección. El pin detiene propagación; dividir el resto en
handlers independientes ya abrió dos fichas con el mismo toque.

`MapPage` admite `/mapa?faculty=<id>` si el ID existe en el catálogo: selecciona
su ficha y, al resolver un destino, limpia la query con `navigate(..., { replace: true })`.
También admite `/mapa?pin=<id>` (y `/mapa?pin=<id>&ir=1`, que abre directamente
«Cómo llegar» hacia ese pin tras resolverlo).
Escucha `location.search` para que «Ver en el mapa» desde Avisos funcione también
estando ya en `/mapa`: si `?pin=` no aparece por filtros activos, limpia los
filtros una vez antes de resolver; si el pin ya venció o fue eliminado, abre la
tarjeta editorial `PinUnavailableNotice` con `SadDogArt` en lugar de ignorar el
toque. Con `?pin=` y una lista no vacía de pines, la rama del pin tiene prioridad;
no hay un fallback general a facultad si ese pin no se encuentra.

### Bienvenida e identidad

La bienvenida de `map/TutorialModal.tsx` se abre en el primer uso de `/mapa` o
desde Ajustes. Espera a que se resuelvan la sesión y el perfil. Las seis láminas
de `map/WelcomeArt.tsx` son SVG locales. `map/walkthrough.css` adapta las escenas
al tema, al movimiento reducido y al tamaño de pantalla. Se puede volver o avanzar con los botones,
los puntos, las flechas del teclado o un gesto horizontal.

La última lámina («Siempre a mano») se muestra siempre, incluso con la app
instalada: si ya está instalada indica «Ya tienes instalada UDP Map» en lugar
del botón de instalación; si no, permite instalarla (priorizando
`beforeinstallprompt` sobre el user-agent de iOS, para que emular iPhone en PC
muestre el botón nativo). En ambos casos ofrece abrir la práctica o explorar
directamente.
Cerrar, omitir, explorar o iniciar la práctica guarda `udpmap.tutorial.v2` en el navegador (subir el sufijo vuelve a mostrarla una sola vez a todos).
`map/TutorialModal.test.tsx` cubre el recorrido, los accesos y la instalación opcional.

El plano blanco plegado sobre fondo rojo de `public/favicon.svg` incorpora el
contorno del isotipo UDP con margen rojo amplio y pliegue central neutro.
El diálogo «Sobre nosotros» reutiliza ese archivo. El selector de sede del mapa
y su equivalente en `/mapa/tutorial` solo muestran el texto y la flecha. El menú conserva la marca roja de
`udp-logo-full.png` y aclara solo el nombre en modo oscuro. Con
`node scripts/generate-icons.mjs` se regeneran ICO, iconos PWA, Apple y máscara
(con escala `0.82` dentro de la zona segura). La marca institucional del menú y
la silueta de notificaciones se mantienen aparte.

### Tutorial del mapa

La práctica se abre desde la última lámina o desde Ajustes. No se vuelve a
preguntar al entrar al mapa. La decisión antigua `udpmap.tutorialMapa.*` ya no
se lee ni se escribe. La bienvenida y la práctica se pueden repetir por separado.

`/mapa/tutorial` es práctica viva sin bloqueo: pines de `practiceData` (protagónico
temporal «Sala libre · Piso 2» con foto local, ubicados dentro del perímetro real
de la facultad elegida mediante `pinesEnFacultad`) y estado local. No llama a
Supabase ni escribe en `uiStore`, `filterStore` o el almacén demo; por eso
buscador (fiel a `MapSearch` con `searchPlaces` y sin teclado móvil para no
mover el viewport), ficha (espejo de `PinDetail` reutilizando `PinBadges` con
anillo sobre «Expira en…» y `PhotoCarousel`, más voto/favorito/vista previa de
«Cómo llegar»), retícula en gota arrastrable, formulario (`Lugar · Evento ·
Reporte` y mosaico de categorías), filtros, selector de `Sede` y vista `2D / 3D`
son versiones de práctica funcionales, y `PracticeMap` comparte con `MapView`
estilo, capas, extrusiones 3D y `pinMarker` pero no su instancia. La etapa y los
objetivos (`encabezado`, `detalle` e `instruccion`) se derivan del estado en
`etapas.ts`, función pura con pruebas; la práctica ofrece además «Omitir paso»
en cada etapa.

`shared/ui/Guia` es la capa guía no bloqueante: portal a `body` con z-index
5000, sin velo oscuro ni bloqueadores de pantalla, anillo suave sobre el control
sugerido (`requestAnimationFrame`, recortado al contenedor con scroll para no
flotar sobre el mapa si un resultado queda oculto), etiqueta direccional
configurable (`Toca aquí` o `etiquetaPuntero` propia) y tarjeta editorial
(5 puntos, pista de acción, «Omitir paso», margen inferior configurable sobre
`BottomNav` y atajos `Conoce:` en la última etapa). Señala el primer
`[data-guia]` visible de la lista y se oculta mientras exista un
`[data-guia-real]` (`UpdatePrompt`, `NotificationBanner`).

## Rutas y orientación

«Cómo llegar» funciona **100 % en el dispositivo ($0 APIs externas)** mediante
el motor multi-capa `shared/utils/routing/` (`UnifiedCampusRouter`), eliminando
por completo `routing.ts` (OpenRouteService / OSRM), `WayfinderSheet` y
`IndoorRouteSheet`.

El motor fusiona en un solo grafo de búsqueda A* (perfiles `fastest` y
`accessible` calculados en paralelo en milisegundos):

1. **Red peatonal de calles locales** (`public/data/campus-walk-graph.json`,
   generado con `npm run gen:walk-graph` desde OpenStreetMap para Centro/República
   y Huechuraba; excluido del precache inicial y servido vía `StaleWhileRevalidate`
   en Workbox para operar offline tras el primer uso).
2. **Grafos interiores explícitos** (`nav_nodes` / `nav_edges` de Supabase o
   demo) por facultad y planta.
3. **Infraestructura de pines reales** (`entrada`, `rampa`, `ascensor`,
   `escalera`, filtrando pines ancla de facultad) y **red de visibilidad peatonal
   interior de campus** (rodeando las huellas de edificios por vértices
   exteriores sin atravesar construcciones ajenas, con paso interior recto desde
   cada entrada a calle hacia el patio y una sola puerta de patio para edificios
   interiores como `V432-ASTRO` o `CK` para impedir atajos indebidos por dentro).

Cuando el origen GPS está fuera del campus o el viaje cruza campus (p. ej.
Centro ↔ Huechuraba), `googleMapsLink.ts` entrega un `externalHandoff` honesto
con enlaces profundos `$0` a Google Maps y Apple Maps apuntando a la **entrada
óptima** del destino, la estación de Metro más cercana y el botón «Ver guía
interior» para revisar el recorrido desde el acceso al llegar. Si un edificio no
tiene ascensor o rampa verificada hacia la planta pedida en modo «Sin escaleras»,
se informa la barrera en lugar de simular una ruta accesible.

## Navegación interior

La experiencia unificada Pin-a-Pin se monta de forma diferida (`React.lazy` en
`MapPage`, solo cuando `navigationStore.mode !== 'idle'`) a través de
`wayfinding/NavigationShell` con el lenguaje editorial de papel, tinta y rojo
UDP (`wayfinding/wayfinding.css`, ámbito `.nav-shell`, coherente con Perfil,
Foro, Avisos y la barra lateral). Sus puntos de entrada se mantienen sobrios:
`PinDetail` («Cómo llegar»), `FacultyDetail` (botón de icono junto a compartir)
y la query `/mapa?pin=<id>&ir=1`.

Durante `planning`, `picking-endpoint` y `active`:

- `Layout` oculta `<BottomNav />` en `/mapa` y `MapPage` oculta buscador,
  filtros, selector de sede, `IndoorTopBar` y fichas abiertas para despejar el
  mapa, manteniendo `FloorSelector` y los pines tocables durante `planning` y
  «Elegir en el mapa» (`MapSearch` y `EndpointPicker` comparten `shared/ui/PlaceBadge`).
- `MapView` oculta marcadores sociales y sus controles `Locate`/`Compass` solo
  en `active` (reemplazados por `ActiveMapControls`); en `planning` tocar un pin
  fija origen si aún no hay ruta (ej. fuera del campus) o cambia el destino si ya
  hay ruta trazada.
- No se fuerza `viewMode = '3d'` al navegar: el usuario mantiene libertad `2D ↔ 3D`
  en todo momento. Al salir o desmontar `MapPage`, se limpian capas `nav-route-*`,
  `indoor-route*`, etiquetas `nav:`, síntesis de voz y `centerClampedToGround`.

| Pieza                              | Responsabilidad                                                                                                                                                                          |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared/utils/routing/`            | Motor on-device multi-capa: `streetGraph`, `graphBuilder`, `astar`, `instructions`, `track`, `geojson`, `googleMapsLink`, `router` (`UnifiedCampusRouter`) y constructores livianos `endpoints` |
| `shared/stores/navigationStore.ts` | Estado global Pin-a-Pin (`mode`, `origin`, `destination`, `profile`, `activeStepIndex`, voz y retorno a `PinDetail`)                                                                     |
| `shared/utils/indoor/`             | Lógica pura en metros y geometría 3D compartida: proyección, grafo, microdirección, línea de tiempo, pasillo generado, `floorLayout`, `coreShapes`, `wallSegments` y `suggestRoomBox`    |
| `wayfinding/NavigationShell`       | Orquestador lazy (`PlannerHeader`, `PlannerSheet`, `EndpointPicker`, `MapEndpointReticle`, `ActiveManeuverBanner`, `ActiveBottomBar`, `ActiveMapControls`, `ManeuverIcon`), voz y simulación |
| `wayfinding/useUnifiedRouter`      | Carga lazy de `/data/campus-walk-graph.json` (con timeout y sin envenenar caché offline), `nav_nodes`/`nav_edges` globales y pines infra (`entrada`, `rampa`, `ascensor`, `escalera`)     |
| `wayfinding/useEndpointSearch`     | Buscador Pin-a-Pin unificado (`placeSearch` + `roomSearch` + pines vivos + entradas cercanas con rampa + favoritos/recientes)                                                            |
| `wayfinding/routeLayers` / `indoorLayers` | Capas 2D cápsula (casing + fill por perfil, pisos inactivos punteados, aproximados con puntos, chevrons procedurales, hitos en `LabelOverlay`) y cinta/figura 3D multi-facultad        |
| `wayfinding/navSceneStore`         | Store liviano (`touchedFacultyIds`) que conecta `NavigationShell` con `IndoorScene` sin arrastrar el motor de ruteo al bundle inicial                                                    |
| `wayfinding/useNavGraph` / `resolveTarget` / `RoomMicroaddress` | Grafo por facultad y microdirección de sala mostrada en `PinDetail` antes de pedir ruta                                                                             |
| `wayfinding/IndoorScene`           | Losas 3D (`SLAB_DEPTH = 0.35 m`, translucidez `0.78`, `slabAboveSurface: true`), muros bajos, núcleos 3D (`coreShapes`), salas y pines elevados; en navegación renderiza `touchedFacultyIds` |
| `wayfinding/LabelOverlay`          | Etiquetas, hitos `nav:` y marcadores HTML a la altura de su planta con la matriz de MapLibre                                                                                             |
| `shared/lib/mapInstance`           | Instancia del mapa y época de estilo publicadas por `MapView`                                                                                                                            |

`wayfinding` lee de `mapping` y `shared`; no importa componentes de `map` (solo
utilidades puras de búsqueda en `useEndpointSearch`). El mapa se publica en
`shared/lib/mapInstance` para actualizar la simulación y la cámara sin re-renderizar
la pantalla en cada frame.

`uiStore.indoorNavFacultyId` y `navigationStore.mode` pausan la entrada/salida
automática por zoom y mantienen visibles las losas 3D de las facultades tocadas
(`touchedFacultyIds`) cuando `viewMode === '3d'`.
En modo `3d` y sin planta elegida («Todo»), `IndoorScene` enseña los edificios
por FUERA: `facade.ts` levanta fachada con ventanas y el techo de
`buildings.roof_style`, y el color de `/admin/mapeo` queda como un tinte.
`streetFacades.ts` guarda los frontis modelados a mano (Ejército 441, Vergara 432
y Astronomía; la Biblioteca y Ciencias Sociales, en `libraryFacades.ts`; la
manzana de Aulario 1 y 2, Grajales 1746/1736, DTI, Centro de Deportes y Clínica
Psicológica 1775, en `aularioFacades.ts`; la FAE Huechuraba —Edificio Aulas
Barra, Edificio Cubo, Zócalo y módulo de servicios—, en `faeFacades.ts`; la
manzana de Salud y Odontología y Casona de Filosofía 260, en
`saludFilosofiaFacades.ts`; Educación 210, Comunicación y Letras 240, Medicina
y Salud 233/Clínica Odontológica 219 y Medicina 141, en
`oesteMedicinaFacades.ts`; y Facultad de Psicología (Casona Vergara 275,
Edificio Norte V249, Anexo Poniente y Decanato Grajales 1898 con su cúpula), en `psicologiaFacades.ts`), por id
de edificio y rumbo de la calle, no por coordenadas. Un frontis puede repartirse
entre dos edificios (`part`) y un edificio tener varias alturas (`tiers`), que
`buildingVolumes` entrega igual a la fachada y a la sombra. Van en
la capa `indoor-floor-facade`, que hereda clics y orden de las plantas. Al elegir
piso o navegar vuelve el interior: `IndoorScene` renderiza las losas coloreadas
(`buildings.color ?? BUILDING_COLOR`, opacidad `0.78` y acabado plano sin
degradado, idéntico a `/admin/mapeo`), los huecos reales de escaleras/ascensores
(`safeCutHoles`) y los núcleos 3D (`coreShapes`, con descanso limpio al aislar
el piso 1) de todas las facultades con interior mapeado (`allInteriorFacultyIds`).
Las capas `indoor-floor-*` y `indoor-cores-3d` se insertan debajo de
`mapping-areas-label` y `mapping-buildings-label`, así los nombres de edificios
conservan la tipografía cartográfica limpia con halo blanco (sin cajas blancas,
idéntico a `/admin/mapeo`). `MapView` oculta las huellas 2D y la caja maciza de esos edificios (`in3d: true`)
y excluye en OSM (`setBaseBuildingsHidden` + `osmExclusionFilter`, compartido
también con `OSM: Auto` en `MappingCanvas`) tanto la capa 2D `building` como
todo bloque 3D `building-3d` que toque o solape una huella modelada mediante
`['>', ['distance', MultiPolygon], 0]`
(no `within`, porque en MapLibre GL JS `within` solo evalúa puntos/líneas y
devuelve `false` sobre polígonos). Al entrar en la facultad activa (`indoor3dFacultyId`),
`IndoorScene` delega nombres de sala (con halo limpio) y pines interiores a
`LabelOverlay` mediante `resolveElevatedPinBuildingId`, eleva subterráneos
(`-1`, `-2`) hasta `z = 0` (`useIndoorLift`), destaca el edificio enfocado
atenuando los vecinos y ocultando sus etiquetas y núcleos, y filtra áreas
`Sin definir`. Mientras se navega en 3D se apaga `centerClampedToGround` para
centrar plantas altas y se restaura al volver a 2D o salir.

El enlace directo `/sala/<código>?ir=1` que proponía el plan sigue pendiente; las
salas y pines se abren con `/mapa?pin=<id>` y arrancan indicaciones con
`/mapa?pin=<id>&ir=1`.

## Editor de mapeo

`MappingPage` orquesta árbol, propiedades, herramientas y mutaciones;
`MappingCanvas` dibuja otra instancia MapLibre; `editorStore` conserva selección
y borrador; `api.ts` y `demoStore.ts` comparten el contrato de operaciones.

La jerarquía es facultad → edificio → planta → área, con áreas exteriores sin
edificio ni planta. La chincheta de una facultad nueva sale de su perímetro.
El volumen propio usa exclusivamente `height_m` positivo; `buildingHeightM`
no infiere altura de plantas ni de otro dato. Sin altura declarada devuelve cero;
guardar cero lo convierte a NULL. El estilo base puede representar edificios
de OSM por separado. El calco de OSM no acredita precisión catastral.

Se retiró deducir altura de las plantas para evitar superponer un volumen
propio a edificios que el estilo OSM ya representa. La altura manual cubre
los casos que necesitan esa representación propia, no una segunda copia general.

En el editor, el 3D no levanta un bloque macizo: `floorLayout.ts` (re-exportado
en `floorPlan.ts`) apila una losa por piso sobre la huella (`floorSlabs`),
repartiendo `height_m` o `DEFAULT_FLOOR_HEIGHT_M`, y eleva subterráneos cuando
se seleccionan. La planta elegida va en verde con muros bajos 3D
(`wallSegments.ts`) y puertas arrastrables que abren y cierran el vano en vivo
(`updateNavNode`), mientras las losas superiores se ocultan para no taparla.
Inclinado, la huella y las áreas planas del suelo se ocultan; la huella conserva
opacidad 0 para seguir respondiendo al clic. Ponerse vertical no sale del modo
3D (solo el botón 2D). Al mapear un piso, los puntos fuera quedan en su borde
(`clampToPolygon`). `coreShapes.ts` (re-exportado en `stairShapes.ts` y
`doorShapes.ts`) dibuja escaleras, ascensores, puentes y `safeCutHoles`.
El botón `OSM` tiene 3 estados (`Auto` oculta solo edificios ya trazados,
`Todo`, `Oculto`) y se recuerda en `localStorage`. Desde `PinFloorPanel`, los
pines sin `area_id` permiten sugerir un borrador acotado (`suggestRoomBox.ts`)
para `sala`, `computacion`, `casino` y `bano`, o crear un núcleo 3D para
`ascensor` y `escalera` (`rampa` queda solo como pin), enlazando `pins.area_id`
y ofreciendo aprobar pines pendientes en el mismo paso.

La ficha del edificio fija cuántos pisos y subterráneos tiene. `planFloors` crea
o quita las plantas al guardar, pero nunca quita una que tenga áreas: borrarla
se lleva sus salas en cascada, y eso se hace desde el árbol, que lo confirma.
En facultades con perímetro trazado pero aún sin edificios, la ficha de facultad
(y un acceso directo en `MappingTree`) ofrece **«Pisos rápidos»**, que crea en
un paso un edificio base con la huella del perímetro y sus plantas por defecto
para habilitar el selector de pisos 2D sin esperar al mapeo detallado. En el
árbol, el contador de `Exterior` excluye escaleras y ascensores (`isCoreKind`),
que se cuentan aparte como `Escaleras y ascensores`. Un área dibujada con «Exterior» elegido sobre un edificio, o con el edificio
elegido y sin planta, ofrece elegir uno de sus pisos antes de guardar.

Crear y retrazar un edificio son modos distintos en `MappingPage`
(`buildingMode`), y elegir otro edificio abandona el que esté en curso. Antes
el guardado tomaba el id de la selección, y elegir un edificio a mitad de un
alta sobrescribía ese edificio. Un alta usa `createBuilding` (INSERT, nunca
upsert) con un id libre de `buildingId.ts`.

`undoStack.ts` guarda la inversa de cada operación ya guardada: crear, editar
y borrar edificios, plantas y áreas, dividir, copiar planta y colocar salas.
Ctrl+Z deshace primero el borrador y, sin borrador, lo último guardado. La pila
se vacía al cambiar de facultad. Restaurar lo borrado crea filas nuevas, así que
las áreas cambian de id y no vuelve lo que colgaba de ellas, como nodos de
navegación o el `area_id` de un pin. El grafo de navegación y las facultades
no entran en la pila.

El editor permite selección, rectángulos, polígonos y calco, edición de vértices
con imán en vivo (`SNAP_TOLERANCE_M = 1.6 m`, tanto al arrastrar vértices sueltos
como al mover rectángulos completos contra edificios vecinos o perímetro),
ajuste a referencias y modo ortogonal, división y copia entre plantas. Consulta
los handlers de teclado de `MappingPage` y los modos de `editorStore` antes de
documentar un atajo. La herramienta de sala/importador coloca un pin: no propone
automáticamente un contorno de habitación.

La herramienta «Navegación» (N) edita el grafo planta a planta con
`NavEditorPanel`: puertas ajustadas al borde de un área (la de la sala gana a
la del pasillo), eje de pasillo que genera nodos, cadena y salas detrás de cada
puerta (`shared/utils/indoor/corridor.ts`), escaleras y ascensores con su
`shaft`, entradas, puntos exteriores y uniones a mano. «Unir plantas» crea las
aristas verticales entre plantas consecutivas del mismo núcleo. La validación
(`validate.ts`) se recalcula con cada cambio y lleva al nodo afectado. El lienzo
solo pinta `navEditorStore.overlay` y entrega los clics; cambiar de planta no
saca de la herramienta. Las salas generadas toman el código de un pin de su
área si lo hay.

`PinFloorPanel` asigna planta a pines en lote; no es movimiento geométrico masivo.
`RoomImportPanel` usa el catálogo EIT como apoyo a colocación manual. El modo demo
reproduce sus cascadas en memoria y arranca con un solo edificio: Vergara 432
del prototipo de navegación (`shared/utils/indoor/sampleBuilding.ts`), con
plantas 1–5, áreas y grafo. Es un edificio supuesto en la georreferencia del
prototipo, con ids `demo-v432-*`; sin él «Cómo llegar» no se puede probar sin
base. Nada más del mapeo demo se inventa.

`mapping/api.ts` también lee y escribe `nav_nodes` y `nav_edges`. Vive aquí y
no en `wayfinding` porque lo escribe el editor de este dominio y el demo tiene
que borrar nodos al borrar plantas o edificios; `wayfinding` solo lee. Una
arista repetida en cualquier sentido choca con un índice sobre expresiones que
no admite `on conflict`: quien crea aristas filtra las existentes.

### Validación geométrica y recuperación

`validateArea` impide nombre vacío, forma insuficiente, área menor de
`MIN_AREA_M2` (2 m²) y salida del contenedor con tolerancia de 1 m. El solape
con áreas vecinas de la misma planta avisa, no bloquea, si supera el mayor de
2 m² y el 1 % del área: puede ser deliberado, por ejemplo un quiosco dentro
de un casino. `validateBuilding` avisa si sale de la facultad; no comprueba
solapes entre edificios. `validateFaculty` exige perímetro al crear y un mínimo
de 100 m²; al editar permite corregir metadatos sin aportar otro perímetro.

Son aproximaciones: contención por vértices/anillo exterior, proyección local y
muestreo de intersección en casos cóncavos. `geo.ts` también devuelve metros
mediante Haversine; no dividas las APIs en «grados frente a metros» por nombre
de archivo.

La cobertura actual suma huellas y áreas exteriores, puede contar solapes dos
veces y se limita al 100 %. No calcula huecos por planta. La confirmación de
borrar una planta enumera áreas, no todos sus pines. Los errores de guardado
pueden salir por toast; el borrador sobrevive en memoria, no como persistencia
local garantizada.

`downloadExport` descarga archivos TypeScript; no escribe en el repositorio ni
alimenta el demo. Las referencias históricas a ese enlace describían un objetivo
no implementado. Al borrar facultades, los controles UI no reemplazan las demás
FK que pueden impedir el borrado en la base.

## Pines, lugares y eventos

`pins/api.ts` concentra creación, edición, ubicación, fotos e interacción;
`usePins` gestiona filtros y realtime. La API admite límites geográficos, pero
el hook actual llama a `fetchPins(null, filters)`: panear no cambia su query.
El límite remoto es 300 pines vivos ordenados por creación, sin cursor o paginación
real. `boundsSnapshot` conserva una instantánea síncrona para otros consumidores,
no una suscripción que dispare el fetch en cada movimiento. `CreatePinModal` e
`IndoorFields` preparan la publicación (incluyendo el selector opcional
`Hasta piso` para lugares y eventos multipiso) separando la taxonomía en tres
pestañas sin duplicar infraestructura fija en reportes: **Lugar** (17
categorías de infraestructura fija sugeribles por estudiantes a 30 días, más
`entrada` y `easter-egg` solo para staff), **Reporte** (8 categorías efímeras:
`sala-libre` 4 h, `ayudantia` 4 h, `estudio` 6 h, `food-truck` 8 h,
`incidencia` 12 h, `objeto-perdido` 72 h, `objeto-encontrado` 72 h y `otro`
24 h; `silencio` queda oculta en alta y filtros pero conservada en la tabla
para pines históricos) y **Evento** (8 categorías: `charla`, `feria`, `taller`,
`deporte-evento`, `exposicion`, `cine`, `cultura` y `fiesta`, con tope de
duración de 7 días para comunidad y 60 días para oficiales, más aviso
automático al buzón de administración por eventos no oficiales). `PinDetail`,
`PlaceReviewDialogs` y `usePinActions` gestionan la ficha (al compartir arma
un texto estructurado con `shared/utils/pinShare.ts`: tipo, categoría, título,
fecha/ubicación, descripción y enlace directo al pin), la revisión amable
(verificar con nota opcional conservando autoría —con advertencia suave y
aviso irónico `ephemeralPromoted` si el equipo fija un reporte efímero—, quitar
verificación, rechazar sugerencia o eliminar un pin ajeno con motivo opcional
mediante `moderator_delete_pin`) y las tarjetas editoriales tras sugerir,
verificarse (`AboutDogArt`) o retirarse/rechazarse/desverificarse un pin
(`PlaceModerationNotice` y `PinUnavailableNotice` con `SadDogArt`). El ciclo de vida, campos protegidos y cupos están en
[base de datos](base-de-datos.md#ciclo-de-vida-de-un-pin).

Para un lugar verificado, `PinDetail` ofrece «Solicitar eliminación» al autor
estudiante. `ReportContentDialog` omite los motivos de denuncia en este caso y
`ReportsPanel` permite conservar o eliminar. Las correcciones de texto, código
y planta se guardan sin aprobación y aparecen en la bandeja de administración.
En entornos existentes aplicar primero `20261224020000_student_place_suggestions.sql`
y después `20261224030000_verified_place_review.sql`, ambas en `supabase/migrations/`.

La creación del pin y la carga de fotos/programa no forman una sola transacción
cliente. `CreatedPin` puede devolver `photosFailed` o `scheduleFailed`:
el pin ya existe aunque esa parte accesoria falle. Recupera esa parte sobre el
pin existente; repetir toda la creación puede duplicarlo o chocar con
`PIN_LOCATION_OCCUPIED`.

Los errores RPC se propagan sin envolver para conservar SQLSTATE.
`dbErrorMessage` y `isUserFacingDbError` distinguen objetos planos y mensajes
P0001; convertirlos sin más en `Error` o `String(error)` puede perder la
explicación y mostrar `[object Object]`. `uploadPinPhotos` compensa fallos
de subida quitando archivos sin fila;
el GC limpia archivos asociados a filas eliminadas. No confundas ambos dueños.
`place_photos` representa galerías de facultad, edificio o área; no se heredan
automáticamente las fotos entre recintos.

`events/api` gestiona RSVP y `events/events.css` (ámbito `.events-shell`)
aplica el lenguaje de papel, tinta y rojo UDP. `EventCard` muestra la portada
de `pin_photos` cuando existe (los afiches/fotos del modo demo viven en
`public/demo/`, excluidos de `globIgnores` del precache PWA). `EventsPage`
protege el RSVP con `guard('event.rsvp')`, filtra por facultad (partiendo en
«Todas las facultades»), muestra la tarjeta editorial `PinUnavailableNotice`
con `SadDogArt` si un `?event=` ya venció o fue retirado (al igual que
`ThreadDetailModal` cuando un `/foro?thread=` ya no existe), muestra
«Quién va» al creador o a `admin` (coincidiendo con `event_attendees`) y
agrupa eventos de varios días bajo la fecha filtrada. `event_rsvp_counts`
ofrece agregados públicos y `event_attendees` restringe nombres a autor o
admin. `EventCard` usa `RSVP_PUBLIC_THRESHOLD` como decisión de interfaz; ni
el umbral ni ocultar cero son la barrera de privacidad. `useMyEvents` lleva
los eventos marcados al perfil. `EventCalendarDialog` permite salto de fecha.

## Foro, perfiles y administración

El foro (`forum/forum.css`, ámbito `.forum-shell`) y el perfil
(`profile/profile.css`, ámbito `.profile-shell`) usan el mismo lenguaje de
papel, tinta y rojo UDP que `Avisos` y `/admin`. Pulsar el contador de
comentarios en `profile/components/ReportCard` llama a `uiStore.openPinComments`
y abre la ficha del mapa enfocando `pins/CommentSection`. El foro y
`pins/CommentSection`
comparten `shared/ui/CommentItem` y
`shared/utils/comments.ts`. Los pines mantienen enlaces, denuncias de tipo
`pin_comment`, confirmación de borrado y límite de 400 caracteres con mención.
Al interactuar con los comentarios se expande la ficha móvil mediante `sheetState`.
`pins/comments.test.ts` cubre respuestas y borrado en demo.

`shared/utils/comments.ts::buildCommentTree` agrupa las respuestas bajo la raíz a un
nivel visible; las menciones conservan el contexto de respuesta. No es un árbol
visual de profundidad arbitraria. Votos usan RPC y publicaciones oficiales
dependen de autorización servidor.

`authStore` contiene Google ID token, método OAuth alternativo y sesiones demo.
`fetchProfile` resuelve rol y metadatos; `loading` protege el guard de admin
mientras se conoce el rol. Los perfiles públicos usan `profiles_public` sin
correo. Eso no prueba privacidad de la tabla `profiles`: revisa
[las observaciones SQL](base-de-datos.md#discrepancias-y-observaciones-abiertas).

`ReportsPanel` reúne cola de denuncias, sección de sugerencias de lugares
pendientes (con acceso directo al mapa, verificar con nota y rechazar con
motivo), sección de eventos comunitarios por verificar (`verify_event` en 1
toque, conservando autoría y vencimiento) y avisos del equipo. `UsersPanel` y `EditUserDialog`
permiten cambiar rol y editar nombre, facultad, carrera y año de ingreso
mediante `admin_update_user_profile` (también en demo sobre `MOCK_PROFILES`),
registrando `profile_updated` en `ActivityLogPanel`. `NotificationCenter` muestra
avisos personales y preferencias (`PushCard` ofrece un interruptor editorial
limpio para Web Push y `NotificationPreferences` separa `Eventos` —recordatorios
con App/Push activos— de `Eventos verificados`, con App ON, Push OFF por defecto
y selector multiselección de facultades y espacios como Biblioteca o Deportes). `features/notifications/inbox.css` presenta la bandeja, el menú de acciones y los estados vacíos. `SettingsPanel` concentra autotest, entregas por servicio y la vista previa
de inicio (`profileSetupPreview`, `LoginModal` con `useOneTap={!user}` y
bienvenida) para probar sobre `/mapa` sin modificar el perfil ni la base;
`BroadcastPanel` difunde. `CapabilitiesEditor` configura capacidades, aunque
parte de su alcance aún no se aplica a todas las RPC/interfaz.
El diseño editorial de `/admin` vive en `admin/admin.css` (ámbito `.admin-shell`,
papel/tinta y `DM Sans Variable` compartidos con la bienvenida, con acento rojo
UDP en navegación y métricas clave); `AdminLayout` agrupa las 7 secciones en
tres bloques (`Día a día`, `Comunidad y mapa`, `Sistema`) con `Actividad` como
pestaña de `Resumen`, `Facultades` como pestaña de `Contenido` y `Denuncias`
renombrado a `Revisión`. Muestra rail lateral en escritorio (`lg+`) y barra
inferior de 4 accesos + hoja compacta «Más» (3 elementos) en móvil/tablet; ambas
se ocultan en `/admin/mapeo` para preservar el lienzo.
El contrato de sesiones y avisos está en [notificaciones](notificaciones.md).

## Base visual compartida

`src/styles/index.css` declara tokens semánticos en `@theme inline` que leen
las variables de `:root` y `.dark`: `bg-sheet`, `bg-card`, `bg-subtle`,
`border-warm` y `brand` / `brand-dark`. Un token sustituye un par
`claro dark:oscuro` solo si pinta lo mismo; los pares con otro tono oscuro
siguen escritos a mano.

En `@layer components` viven las clases de solo estilo: `ui-card`, `ui-sheet`,
`ui-input`, `ui-chip`, `ui-press` (respuesta al pulsar) y `ui-stagger`
(entrada escalonada de listas). Hay un único anillo `:focus-visible` global y un
bloque `prefers-reduced-motion` que apaga las animaciones decorativas. Nada de
esto se aplica a los marcadores de MapLibre, cuyo `transform` es de la librería.

El borde `#E6E0D5` / `white/[0.07]` de muchas tarjetas no es `border-warm`
(`#E5DEC9` / `white/[0.09]`): son tonos distintos y siguen escritos a mano.

`shared/ui/Button` exporta `Button` (variantes y tamaños `sm` 32 px, `md` 40 px,
`lg` 48 px y `pill`, la acción de 40 px con texto `xs` y radio `2xl` de hojas y
paneles) e `IconButton` (32, 40 o 44 px, con `aria-label` obligatorio en el
tipo; forma `round` o `square` —radio `xl`, el de las cabeceras de hoja— y
variante `muted` para cerrar o descartar). Un botón nuevo debería partir de
ellos antes de repetir clases. Pasar en `className` una utilidad que choca con
las del componente (otro radio, alto o color) no es fiable: Tailwind ordena las
utilidades del mismo tipo por nombre, no por su posición en la cadena. Si hace
falta otra forma o tamaño, añádelo como prop.

`shared/ui/SectionLabel` pinta los títulos de sección y rótulos repetidos
(`admin`, `field`, `menu`, `filter`). Para buscar sin tildes está `foldText` en
`shared/utils/text`, y `isLivePin` (si un pin sigue publicado) vive en
`shared/utils/expiry`.

## Límites entre dominios

Hay ciclos entre `map`, `pins` y `mapping`. El mapa consume pines y mapeo;
pines consulta caché interior al crear/mover; mapeo edita pines y utiliza
presentación compartida. `Sidebar` también importa autenticación y avisos desde
`shared/ui`. La convención de fronteras es una norma de contribución, no una
propiedad ya cumplida por todo el árbol.

Extrae una regla pura a `shared/utils` si la necesitan capas que no se conocen.
No crees catálogos paralelos para evitar un import: geometría y facultades ya
mostraron el coste de sincronizar dos fuentes. La deuda está en
[arquitectura](../decisiones/arquitectura.md#deuda-y-consecuencias).

## Configuración y documentación como entradas

| Fuente                             | Consumidor o propósito                                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------ |
| `vite.config.ts`                   | Versiones, PWA, `update-info.json`, alias, code splitting (Rolldown) y Vitest       |
| `docs/CHANGELOG.md`                | Solo la sección `## <versión de package.json>` llega al aviso de actualización       |
| `package.json` (`version`)         | Única fuente SemVer; `shared/utils/appVersion.ts` la valida y le añade el commit     |
| `CLAUDE.md`                        | Origen de instrucciones; `scripts/gen_agents.mjs` produce los derivados              |
| `docs/referencia/base-de-datos.md` | Ruta que comprueba el hook de esquema                                                |
| `scripts/gen_seed_full.ts`         | Seed público; no provisiona admins, perímetros ni interior                           |
| `public/places/` y `supabase/seed/fotos_facultades_y_areas.sql` | Galerías y portadas HD por defecto de facultades, edificios y áreas exteriores (no precacheadas por PWA) |
| `supabase/seed/campus_centro_geometria_limpia.sql` (y `.down.sql`) | Ajuste geométrico/topológico reversible de las 3 manzanas de Campus Centro (sincronizado con `manzana_*.sql`), metadatos mínimos de BNP/FCSH y tonos sobrios de FIC (aplicación manual en SQL Editor) |
| `scripts/build-walk-graph.mjs`     | Genera `public/data/campus-walk-graph.json` desde OSM (`npm run gen:walk-graph`)     |
| `supabase/schema/baseline.sql`     | Reconstrucción del esquema; cron y configuración externa requieren pasos adicionales |
| `supabase/config.toml`             | JWT de gateway desactivado para las funciones con autorización propia                |
| `vercel.json`                      | Reescritura SPA                                                                      |
| `wrangler.toml`                    | Configuración de assets SPA alternativa; su presencia no acredita un despliegue      |
| `.github/workflows/ci.yml`         | Calidad y build; sin migraciones o despliegue automático                             |
| `.claude/settings.json`            | Aviso de documentación DB y generación de instrucciones                              |
| `.claude/skills/mapear-con-fotos/`  | Skill para mapear desde fotos: calce, medidas, validación, SQL y modelado 3D         |

`public/push-sw.js` se mantiene como fuente; `sw.js` se genera.
`src/styles/index.css` importa DM Sans Variable desde `@fontsource-variable/dm-sans`
para toda la interfaz. Vite empaqueta los archivos localmente. Los datos técnicos
de administración y mapeo conservan la fuente monoespaciada del sistema.
Los scripts de iconos pueden sobrescribir assets. Los perímetros de facultad
viven solo en la base de datos y no deben restaurarse desde archivos estáticos.

## Desajustes locales conservados

La reorganización no corrigió estos desajustes de aplicación/configuración:

- `udp-map-demo` pasa `--mode demo` pero eso no desactiva credenciales.
- Los nombres oficiales fijos siguen dependiendo de revisar alcance de
  moderadores y atribución, no solo de traducir un texto.

Estos casos tienen origen en el mapa anterior y siguen localizables en los
archivos indicados; no se presentan como discrepancias corregidas por mover docs.

## Dónde intervenir

| Cambio                       | Leer y tocar primero                                                                |
| ---------------------------- | ----------------------------------------------------------------------------------- |
| Marcador, planta, selección  | `MapView`, `pinMarker`, `floorVisibility` y `mappingLayers`                         |
| Rutas y «Cómo llegar»        | `shared/utils/routing/`, `navigationStore`, `wayfinding/NavigationShell` y `routeLayers` |
| Tutorial o práctica guiada   | `map/tutorial/etapas`, `MapTutorialPage` y `shared/ui/Guia`                         |
| Código o importación de sala | [Salas](salas.md), `roomCode`, `roomCatalog`, `RoomImportPanel`                     |
| Crear/editar/mover pin       | `pins/api`, formulario y contrato SQL; también demo                                 |
| Geometría de facultades      | `facultyStore`, `facultiesApi`, editor; no duplicar perímetros                      |
| Modelo o autorización        | Migración + baseline + [base de datos](base-de-datos.md) y tipos cliente si aplican |
| Push/sesión/bandeja          | [Notificaciones](notificaciones.md), store, API, worker, cola Edge y SQL            |
| Actualización de aplicación  | [PWA](pwa.md), `UpdatePrompt`, `swUpdate` y Vite                                    |
| Ruta o sección admin         | `App`, `ADMIN_SECTIONS`, guard y autorización servidor                              |
| Pendiente o decisión         | [Plan](../ROADMAP.md) y decisión correspondiente                                    |
| Reglas para agentes          | `CLAUDE.md` y generación de derivados                                               |

Actualiza este mapa cuando cambie la responsabilidad o estructura, no por variar
el tamaño de un archivo. El [índice](../README.md) orienta la documentación y
el [histórico](../historico/2026-10/documentacion-anterior.md) conserva el mapa
anterior completo.
