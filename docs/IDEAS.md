# Ideas posibles

Notas e ideas por evaluar **fuera del [roadmap](ROADMAP.md)**. Que algo esté
aquí no significa que esté aprobado ni planificado: se mueve a `ROADMAP.md` solo
después de revisarlo con calma y definir su alcance real.

*(Los **links compartidos con preview útil** ya pasaron a [ROADMAP.md](ROADMAP.md); los **pines elevados en 3D según altura de planta**, el **anclaje/compactado de etiquetas de facultades adyacentes** y la **actualización de `maplibre-gl` a `^6.23.1`** ya quedaron implementados.)*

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
- **Límites del mapa en dos zonas independientes (Centro y Huechuraba):** hoy
  `campusBoundary.ts` usa un único rectángulo grande que envuelve todas las
  sedes con margen de 5 km. Se evaluó dividirlo en dos zonas acotadas
  independientes con máscara de dos agujeros y cambio automático de `maxBounds`
  al pasar entre sedes, pero se dejó en pausa para no quitar libertad de
  exploración al usuario. Coordenadas de referencia por si se retoma:
  - *Centro (Ejército + República + 5 Metros: ULA, República, Los Héroes, La
    Moneda y Toesca; Bascuñán Guerrero → Lord Cochrane, Moneda/Santa Mónica →
    sur de Blanco Encalada):* `west: -70.6752, south: -33.4592, east: -70.6540, north: -33.4434`.
  - *Huechuraba (Ciudad Empresarial + FAE; Av. El Salto → Canal El Carmen,
    La Pirámide/Espacio Riesco → Américo Vespucio Norte):*
    `west: -70.6262, south: -33.3998, east: -70.6082, north: -33.3832`.
