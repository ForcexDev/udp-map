# Topografía con fotos

Contenido: [plano](#plano) · [puntos de control](#puntos-de-control) · [techos corridos](#techos-corridos) ·
[alturas](#alturas) · [fachadas](#fachadas) · [cuánto creerle](#cuánto-creerle)

## Plano

Todas las herramientas usan metros desde `zona.origen`: **x al este, y al norte**. En el código, los planos
de `shared/utils/indoor/projection.ts` tienen **y al sur**. Es el error más fácil de cometer: pasa siempre
por lng/lat al cruzar de un lado al otro.

A esta escala un plano equirectangular se equivoca en milímetros. No hace falta UTM.

## Puntos de control

- Reparte: un calce con todos los puntos en un lado extrapola mal en el otro.
- El **error de validación** deja cada punto fuera y lo predice desde los demás. Ese es el que se informa;
  el del ajuste siempre halaga.
- `semejanza` (giro, escala y desplazamiento) es lo correcto para una satelital a plomo. `calzar.py` solo
  pasa a `afin` si predice claramente mejor. `homografia` es para una foto aérea oblicua, sobre puntos del
  **suelo**: los techos no pertenecen a ese plano.
- Un giro de más de 2° en una captura de mapa con el norte arriba indica puntos mal identificados.
- OSM no es catastro: puede errar 1–3 m. Si una esquina suya discrepa y el resto calza, desconfía de ella.

## Techos corridos

La satelital no mira perfectamente a plomo: un techo alto aparece desplazado respecto de su base, siempre
hacia el mismo lado en toda la imagen, y más cuanto más alto. Si ves una pared lateral, ese es el lado
hacia el que se inclinó. Para una huella:

1. Mide el borde del techo.
2. Mide el desplazamiento en un edificio cercano donde se vean techo y pie del mismo muro.
3. Resta esa parte, proporcional a la altura.

Una reja o un cantero están en el suelo: no se corrigen.

## Alturas

De más a menos confiable:

1. **Contar pisos** × 3,3–4 m. La planta baja suele ser más alta. Una mansarda puede *ser* el último piso
   o ir encima: cuenta las filas de ventanas bajo el alero.
2. **Fachada enderezada** (`enderezar_fachada.py`), cuando la foto no está recortada.
3. **Sombra con referencia**: otro edificio de alto conocido en la misma imagen.
4. **Sombra con fecha y hora** (`altura.py sol`): Google casi nunca publica la hora, así que rara vez sirve.

La sombra se mide desde el pie, en la dirección del sol y sobre suelo a la misma cota. Si cae sobre un
techo vecino mide menos de lo real. Si dos métodos difieren más de 15 %, dilo y usa el conteo de pisos.

Referencias útiles: puerta 2,1 m; baranda 1 m; peldaño 17 cm; persona 1,7 m; auto 4,5 m de largo y 1,8 de
ancho; estacionamiento 2,5 × 5 m.

## Fachadas

`enderezar_fachada.py` entrega la imagen de frente con regla: `s` de 0 a 1, de izquierda a derecha, y `z` en
metros. Son las mismas coordenadas de `Face`: lo que lees ahí se escribe directo en el modelo.

- Las cuatro esquinas deben estar en el **mismo plano**. Usa la línea del muro, no la del alero.
- El ancho sale de la huella, no de la foto.
- Pide a Street View poco ángulo de visión; una vista muy abierta curva las rectas y engaña.
- Los bordes que imprime son pistas. Confirma mirando y busca el ritmo: ocho ventanas iguales valen más
  que ocho medidas sueltas.
- Si un árbol tapa parte, usa la simetría o pide otra foto, y anótalo como supuesto.

## Cuánto creerle

Lleva el error hasta el final: una distancia entre dos puntos medidos con ±1 m tiene ±1,4 m. Por eso un roce
de bordes de 4 m² entre dos edificios largos es ruido, y un corrimiento de 4 m es un hallazgo.

Clasifica cada cosa como **medida**, **contada**, **estimada** o **supuesta**, y dilo así al informar.
