# Verificar en la app

## Abrir

Usa una configuración de `.claude/launch.json`. Confirma que lo que responde es **UDP Map**: el puerto 5173
suele estar ocupado por otro proyecto, y ese proceso no se toca. Con datos reales no uses el modo demo: ahí
no hay elementos exteriores.

## Mover la cámara

Vite versiona los módulos al recargar en caliente. Importar por ruta a secas puede devolver **otra copia** del
store, con el mapa en `null`. Toma la URL que la página cargó de verdad:

```js
const url = (s) => performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.includes(s)).pop()
const { useUIStore } = await import(url('stores/uiStore.ts'))
const map = (await import(url('lib/mapInstance.ts'))).currentMap()
const espera = (ms) => new Promise((r) => setTimeout(r, ms))
useUIStore.getState().setViewMode('3d')
useUIStore.getState().setTheme('light')
await espera(3500)
map.jumpTo({ center: [-70.66178, -33.45137], zoom: 19.2, pitch: 52, bearing: 75 })
await espera(3500)
```

`bearing` es hacia dónde mira la cámara: para una fachada que da al oeste (262°), usa cerca de 82. Recuerda
los topes públicos de `MAP_CAMERA` (`maxZoom = 20,5`, `maxPitch3d = 60°`): prueba dentro de ese rango y
comprueba también el tope `60°`. Pon el centro en la vereda, unos metros delante. Solo cambia vista y
estado local, y deja el tema en `system` al terminar. El usuario puede estar usando la misma pestaña.

## Qué mirar

1. **2D móvil claro (`390×844`):**
   - `z = 16,2` (vista campus): nombres de facultades legibles sin colisiones ni recortes (`short_name`
     en lotes chicos), contornos prediales escuadrados sin diagonales raras ni verde ácido en patios.
   - `z = 17,5` (manzana cercana): paleta arquitectónica piedra uniforme (0 edificios invisibles crema
     sobre crema), tipografía homogénea entre sedes de 1 edificio y multi-edificio, borde predial
     terracota nítido **sin líneas dobles ni huecos** entre facultades vecinas, y etiquetas de áreas
     exteriores legibles sin desbordarse bajo el selector de pisos.
2. **2D oscuro (`1440×900`):** `z = 16,3` y `z = 17,5`, comprobando contraste de edificios pizarra,
   perímetros terracota y áreas travertino/salvia.
3. **3D de frente y aéreo (`pitch` 45–55° y tope `60°`):**
   - Cada fachada, con la foto y Google Maps Street View al lado: cuenta pisos y vanos otra vez.
   - El conjunto desde arriba comparado con Google Maps 3D: alturas relativas, encuentros sin brechas
     falsas, azoteas, que el borde predial 2D quede debajo de fachadas/losas y que ninguna mansarda,
     cubierta o `canopy` quede flotando.
   - `setTheme('dark')` y `setActiveFloor(1)` (aparece el interior y se va la fachada; vuelve con `null`).
4. **Rendimiento y consola:**
   - Revisa la consola (`0` errores propios; los «from an earlier page load» son de antes de recargar).
   - Comprueba que rotar/inclinar no trabe el frame ni dispare re-renders, y revisa el tamaño de fuentes
     (`indoor-floors`, `outdoor-solid`, `outdoor-shadow`) si agregaste muchas fachadas o árboles.

Para ver un elemento que el usuario aún no aplicó en la base, genera sus piezas con `outdoorShapes()` y súmalas a
la fuente `outdoor-solid` solo en la página. Dilo al mostrar la captura.

## Rutas

Si moviste edificios o zonas, compara antes y después con una prueba **temporal** en `src/`: arma dos
`UnifiedCampusRouter` (con `zona.json` y con los datos nuevos), `public/data/campus-walk-graph.json` y todos los
pares de pines con `endpointFromPin`. Informa las que cambian más de 5 m y revisa que ningún tramo exterior caiga
dentro de una huella ajena. Un roce de pocos centímetros es ruido. Borra la prueba al terminar.

## Pruebas del repo

Antes de cerrar corre `npm run typecheck`, `npx vitest run`, `npx oxlint src` (y `npm run build` si tocaste
código). `router.test.ts` y `preferencesAndPush.test.tsx` fallan a veces con el equipo cargado, por tiempo.
Córrelas solas antes de culpar a tu cambio, y dilo.
