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
map.jumpTo({ center: [-70.66178, -33.45137], zoom: 19.5, pitch: 62, bearing: 75 })
await espera(3500)
```

`bearing` es hacia dónde mira la cámara: para una fachada que da al oeste (262°), usa cerca de 82. Pon el
centro en la vereda, unos metros delante. Solo cambia vista y estado local, y deja el tema en `system` al
terminar. El usuario puede estar usando la misma pestaña.

## Qué mirar

1. Cada fachada, con la foto y Google Maps Street View al lado: cuenta pisos y vanos otra vez.
2. El conjunto desde arriba (`pitch` 40–55) comparado con Google Maps 3D: alturas relativas, encuentros sin
   brechas falsas, azoteas y que ninguna mansarda, cubierta o `canopy` quede flotando.
3. `setTheme('dark')`.
4. `setActiveFloor(1)`: aparece el interior y se va la fachada. Vuelve con `null`.
5. Zoom 16: que de lejos no quede ruido.
6. La consola. Los errores «from an earlier page load» son de antes de recargar.

Para ver un elemento que el usuario aún no aplicó en la base, genera sus piezas con `outdoorShapes()` y súmalas a
la fuente `outdoor-solid` solo en la página. Dilo al mostrar la captura.

## Rutas

Si moviste edificios o zonas, compara antes y después con una prueba **temporal** en `src/`: arma dos
`UnifiedCampusRouter` (con `zona.json` y con los datos nuevos), `public/data/campus-walk-graph.json` y todos los
pares de pines con `endpointFromPin`. Informa las que cambian más de 5 m y revisa que ningún tramo exterior caiga
dentro de una huella ajena. Un roce de pocos centímetros es ruido. Borra la prueba al terminar.

## Pruebas del repo

`router.test.ts` y `preferencesAndPush.test.tsx` fallan a veces con el equipo cargado, por tiempo. Córrelas
solas antes de culpar a tu cambio, y dilo.
