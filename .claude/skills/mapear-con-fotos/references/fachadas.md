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

## Presupuesto

Un frontis bueno usa 150 a 500 prismas. Si pasas de 800, junta: una junta horizontal es una pieza de lado a
lado, no una por vano. Debe reconocerse a zoom 18; lo que solo se ve a 21 sobra.

## Prueba

Agrega a `facade.test.ts` lo que se puede romper: que el frontis dé a la calle correcta, que un tramo compartido
no invada al vecino y que los volúmenes conserven la superficie.
