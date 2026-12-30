# Datos y SQL

## plan.json

Coordenadas en metros desde `zona.origen` (x este, y norte): puedes copiar las de `medidas.json`.

```json
{
  "facultad": "ingenieria",
  "titulo": "FIC, piso 1 por fuera",
  "nota": "Medido sobre satelital, error típico 1,2 m. A ojo: escalera y bancas.",
  "reemplazar_elementos": false,
  "edificios": [
    { "id": "ingenieria-v432", "techo": "mansard" },
    { "id": "ingenieria-e441", "huella": [[-5.6, 2.2], [-0.4, 3.4], [2.1, -7.3], [-3.2, -8.6]] },
    {
      "id": "ingenieria-bodega",
      "huella": [[-9.3, -14.8], [-2.4, -13.3], [0.2, -31.7], [-6.4, -33.3]],
      "nuevo": { "nombre": "Bodega", "corto": "Bodega", "alto": 4, "color": "#94A3B8", "pisos": [1] }
    }
  ],
  "areas": [
    { "nombre": "Explanada", "tipo": "courtyard", "poligono": [[0, 0], [9, 0], [9, 9]] },
    { "id": "uuid-existente", "nombre": "Jardín", "tipo": "courtyard", "poligono": [[0, 0], [9, 0], [9, 9]] },
    { "nombre": "IEEE", "tipo": "other", "custom": "Organización estudiantil",
      "edificio": "ingenieria-e441", "piso": 1, "poligono": [[0, 0], [2, 0], [2, 2]] }
  ],
  "elementos": [
    { "tipo": "palm", "geom": [-10.3, -3.2], "alto": 9, "ancho": 3.3 },
    { "tipo": "stairs", "geom": [[-5.2, 19.6], [-9.6, 18.5]], "alto": 3.4, "ancho": 1.6 },
    { "tipo": "canopy", "geom": [[0, 0], [20, 5], [23, -11], [4, -16]], "huecos": [[[8, 0], [10, 0], [10, -3]]], "alto": 15 }
  ]
}
```

- `alto` es la **cota final**, no el espesor. Un toldo a 4 m lleva `"base": 4.05, "alto": 4.2`.
- Un área que ya existe se corrige con su `id`: puede haber pines que la usen, y recrearla los suelta.
- Sin `reemplazar_elementos` se agregan al final y no se toca nada de lo anterior.
- El `.down.sql` restaura lo que decía `zona.json`. Vuelve a correr `leer_zona.mjs` justo antes de generar.

## Elementos exteriores

| Tipo | Geometría | `ancho` | Alto típico |
| --- | --- | --- | --- |
| `tree`, `palm` | punto | radio de copa | 5–11 m |
| `lamp`, `bin`, `bollard` | punto | radio | 4 / 1 / 0,7 m |
| `bench` | línea | fondo, 0,55 | 0,9 m |
| `fence` (barrotes), `wall` | línea | espesor del muro, 0,25 | 2–2,4 m |
| `stairs`, `ramp` | línea **de abajo hacia arriba** | ancho | lo que sube |
| `lawn`, `planter` | polígono | – | 0,08 / 0,3–0,6 m (`planter` siempre remata con pasto verde) |
| `slab` | polígono | – | pavimento 0,04 m; pilares, mesas, losas y toldos con `base` |
| `canopy` | polígono; con cuatro esquinas lleva vigas | – | `base` en 0 (o apoyo real) hasta cota cubierta |

Orden: primero pavimentos, luego césped y jardineras, después lo demás. Un pavimento bajo cada zona, con
colores suaves y parecidos entre sí, es lo que más levanta el resultado.

Un tipo nuevo exige migración: CHECK de `outdoor_elements`, `OutdoorElementKind`, `outdoorShapes.ts` y su
prueba, y la referencia de base de datos.

## Zonas

Un patio se divide por cómo se usa y se nombra, no por color de suelo. Que cubran casi todo el perímetro:
donde no hay zona, un pin queda sin lugar. Tipos exteriores: `courtyard`, `green`, `sports`, `parking`.

Un `courtyard` o `green` engancha rutas con los edificios que toca, y un edificio mal ubicado las estorba:
mover uno 4 m acortó una ruta de 119 a 15 m.

## Aplicar

El usuario pega los scripts en el SQL Editor: primero la migración, si la hay, y después los datos. Al
volver, relee la base con `leer_zona.mjs`. Una migración sin aplicar todavía se puede ampliar; una
aplicada no se toca, se crea otra.
