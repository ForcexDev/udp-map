# Ideas posibles

Notas e ideas por evaluar **fuera del [roadmap](ROADMAP.md)**. Que algo esté
aquí no significa que esté aprobado ni planificado: se mueve a `ROADMAP.md` solo
después de revisarlo con calma y definir su alcance real.

*(Los **links compartidos con preview útil** ya pasaron a [ROADMAP.md](ROADMAP.md).)*

## Ideas y riesgos por revisar antes de decidir

- **Tope de 300 pines en `usePins`:** hoy el mapa trae máximo 300 pines vivos
  sin paginación. Si se cargan todas las salas y `computacion` de varias
  facultades, podrían quedar pines fuera; evaluar paginación, filtros por
  edificio/facultad o carga separada de infraestructura fija.
- **Fecha de verificación por semestre:** mostrar cuándo se confirmó una sala u
  horario (p. ej. *«verificado en mar 2026»*) y marcar suavemente lo que lleve
  mucho sin revisar, ya que los papeles de horario cambian cada semestre.
- **Consulta offline en subterráneos:** en pisos `-1` / `-2` suele perderse la
  señal. Evaluar guardar una copia local ligera de salas y direcciones para
  consultarlas sin conexión junto con un aviso claro de modo offline.
- **Colisión de pines en la misma vertical:** en edificios de varios pisos
  (como Ejército 441 o Vergara 432), decenas de salas pueden apilarse; evaluar
  cómo conviven el abanico, la vista por piso y las extrusiones 3D de OSM.
- **Duplicados al aportar salas:** dos personas podrían subir la misma sala con
  distintos formatos (`E441-101`, `S101`, `Sala 101`). Evaluar normalización
  estricta junto con la idea de pre-indexar salas pendientes del roadmap.
- **Correos `@udp.cl`:** evaluar si conviene abrir el acceso a profesores o
  funcionarios con `@udp.cl` (hoy solo entra `@mail.udp.cl`) y su impacto en
  roles, RLS y moderación.
- **Etiquetas de facultades adyacentes al alejar el mapa:** la capa
  `faculty-perimeter-labels` (`minzoom: 14`, `text-allow-overlap: false`,
  `text-padding: 4`) oculta por colisión nombres de edificios vecinos cuando
  se aleja el zoom (p. ej. Ciencias Sociales junto a Biblioteca, Comercio junto
  a Aulario, Instituto de Filosofía junto a Salud, DTI junto a Deportes o
  Postgrado Derecho junto a Derecho). Si en algún momento molesta, evaluar
  reducir `text-padding`/tamaño en zoom lejano, `text-variable-anchor`, siglas
  cortas por zoom (`step` en `text-field`) o `text-allow-overlap: true`.
- **Pines en 3D según altura de planta:** anclar los marcadores de pines a la
  cota `z` de su losa en vista 3D (aprovechando `LabelOverlay`) una vez
  estabilizada la escena 3D de edificios, pisos y núcleos.
- **Actualización de `maplibre-gl`:** evaluar subir desde `^5.24.1` en una rama
  separada para no mezclar cambios del motor con la iteración visual 3D,
  re-validando filtros de estilo, `fill-extrusion` y rendimiento en móvil.
