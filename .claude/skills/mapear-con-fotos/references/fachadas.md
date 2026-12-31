# Modelar fachadas y techos

El dibujo se arma con prismas (`fill-extrusion`): no hay texturas ni curvas. Todo sale de proporción, ritmo,
relieve y color.

## Dónde

- `src/features/wayfinding/streetFacades.ts`: la clase `Face`, la FIC y el registro `STREET_FACADES`.
- `src/features/wayfinding/libraryFacades.ts`: ejemplo con frontis compartido, varias alturas y azotea.
- `src/features/wayfinding/facade.ts`: la fachada genérica, para edificios sin ficha.

Un campus nuevo va en su propio archivo y se registra en `STREET_FACADES` con el **id real** del edificio.

```ts
'facultad-edificio': {
  wall: '#EFEBE2',            // muro de los otros lados
  roof: '#BC5A43',            // opcional: color real de mansarda, hip o azotea plana
  roofCap: '#A59E92',         // opcional: color del remate plano sobre una mansarda
  blind: true,                // medianeras sin ventanas (conserva mansard e hip)
  tiers: { bearing: 99, steps: [{ depth: 3, height: 8 }, { depth: 19.5, height: 11.4 }] },
  faces: [
    { bearing: 262, draw: frontisVergara },
    { bearing: 99, part: [0, 0.525], draw: frontisCompartido },
  ],
},
```

`bearing` es hacia dónde **mira** la fachada (`leer_zona.mjs` da los lados; el rumbo es perpendicular). No se
guardan coordenadas: el modelo sobrevive a que alguien retrace la huella. `tiers` mide el fondo desde esa calle
y lo respeta también la sombra. Cuando `roof_style` es `mansard` o `hip`, `facade.ts` construye la cubierta
completa aunque `blind: true` esté activo (en medianeras ciegas solo se dibujan las `dormers` declaradas en
cada frontis).

## El lápiz

`s` va de 0 a 1, de izquierda a derecha **visto desde la calle**. `z` y `out` van en metros.

| Método | Para |
| --- | --- |
| `box(s0, s1, z0, z1, out, color)` | Muro, marco, cornisa: nace dentro del edificio y sale `out` |
| `slab(s0, s1, z0, z1, desde, hasta, color)` | Pieza suelta, o en la azotea con fondo negativo |
| `glass(...)` / `pane(...)` | Vidrio: varía por paño y de noche se encienden algunos |
| `span(centro, metros)` / `clampSpan` | Pasar un ancho en metros a `s` |
| `dormer(centro, z, alto)` | Buhardilla |

## Capas, de atrás hacia adelante

Separa cada capa al menos 3 cm o parpadearán al alejarse.

1. Muro de fondo: 0,10–0,15
2. Vidrio: 0,10–0,20
3. Reticulado: vidrio + 0,03
4. Muro entre vanos, antepechos: 0,25
5. Machones y pilastras: 0,30–0,40
6. Cornisas: 0,45–0,70
7. Balcones, aleros, jardineras: 0,8–2

El vidrio corrido detrás y los machones delante recortan los vanos solos: es más limpio y usa menos piezas
que dibujar cada ventana.

## Trucos que funcionan

- **Arco u ojiva**: rectángulo más 6 escalones que se angostan. El marco es el mismo, más ancho y detrás.
- **Rampa o antepecho inclinado**: 16 tramos con altura decreciente.
- **Reja**: barrotes cada 30 cm y dos travesaños.
- **Letrero**: líneas, no letras. Un número de calle sí se puede armar con segmentos (`digit`).
- **Irregularidad**: patrón fijo por índice (`(i * 5 + k * 3) % 7`), nunca `Math.random`: cambiaría en cada
  render.
- **Muro cortina**: paños grandes, juntas finas y tono levemente distinto por paño.
- **Azotea**: mide en la satelital y pásalo a metros desde la calle y desde el extremo izquierdo. Comprueba
  siempre el sentido de `s`: parado en la calle mirando el frontis, `s = 0` es tu izquierda (p. ej., mirando al
  oeste con `bearing ≈ 80°`, `s = 0` es el sur y `s = 1` el norte).
- **Cubiertas a cuatro aguas (`hip`)**: la cumbrera sube hasta ~`2,3 m` sobre `eave`; apoya lucarnas y equipos
  de clima sobre esa cota para que no queden enterrados ni flotando.

## Color

Toma el del material a la sombra y acláralo: la luz ya oscurece los lados. Blanco `#FFFFFF`, piedra
`#DAD5CB`, hormigón `#BDB6AA`, vidrio `#7FAAD0` o `#9CC4E2`, hierro `#3A4048`, pizarra `#4A5361`. Un solo acento
fuerte por fachada, y solo si existe. `box` y `slab` ya adaptan a noche, foco y atenuado: no hagas una
versión oscura.

<a id="proteger-fachadas-al-retrazar"></a>

## Proteger fachadas al retrazar huellas

Cuando corriges una huella en BD de un edificio que ya está en `STREET_FACADES`:

1. `streetEdge(ring, face.bearing, outward)` elige el lado cuya normal exterior más se acerca a
   `face.bearing` (con tolerancia angular). Si una corrección gira un lado o parte la cara de calle en
   dos tramos cortos, el frontis puede saltar al tramo equivocado o comprimirse.
2. Si la cara de calle ya calza en satélite z=20 (p. ej. Paseo Ejército en *Medicina y Salud* o *BNP*),
   **déjala fija al milímetro** y corrige solo medianeras y fondos; comprueba también que el fondo mínimo
   siga cubriendo todos los `tiers.steps[].depth` y cualquier `slab(..., -d)` de azotea.
3. Conserva el `id` exacto del edificio en `buildings`: el registro `STREET_FACADES` y los pines activos
   dependen de ese `id`.

<a id="presupuesto-y-rendimiento"></a>

## Presupuesto y rendimiento

`IndoorScene.tsx` construye las fachadas de **todas** las facultades mapeadas dentro de la misma fuente
`indoor-floors` (sin simplificación) y la GPU móvil dibuja todos esos `fill-extrusion` juntos. Además,
la cámara pública limita el detalle a `maxZoom = 20,5` y `maxPitch3d = 60°` (`MAP_CAMERA` en `mapConfig.ts`):

- **Meta por edificio:** `100` a `350` prismas; **tope recomendado:** `500` (sobre `600–800`, simplifica).
- **Consolidación:** usa un solo paño de vidrio corrido detrás + machones delante en vez de una caja por
  ventana; junta cornisas, zócalos y antepechos en una pieza de extremo a extremo.
- **Nivel de detalle útil:** debe reconocerse limpio entre zoom `17,5` y `19,5` a `pitch` 45–60°. Lo que
  solo se distingue a zoom `21–22` o a `pitch` 80° sobra y cuesta FPS en teléfonos de gama media.
- **Escalas en `hip` y arcos:** evita multiplicar segmentos innecesarios en edificios secundarios que solo
  se ven de fondo.

## Prueba

Agrega a `facade.test.ts` lo que se puede romper: que el frontis dé a la calle correcta (`streetEdge`),
que un tramo compartido (`part`) no invada al vecino, que los volúmenes conserven la superficie y, si
remodelas una fachada pesada, que su conteo de prismas siga bajo presupuesto.
