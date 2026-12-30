# Roadmap

Pendientes y decisiones abiertas. La implementación actual se explica en las
[referencias](README.md#que-leer), los motivos en
[decisiones](decisiones/arquitectura.md) y el diagnóstico/fases anteriores en
[el original fechado](historico/2026-10/roadmap-anterior.md).

La revisión local de octubre contrastó el corte `b16bb4b`. «Existe en código»
no acredita datos cargados, migraciones aplicadas ni pruebas de dispositivo.
El commit `f49ced9` registra el despliegue del rework push; verificar el entorno
es una tarea distinta. No se conserva «Push 0–6 sin desplegar» como estado vigente.

## Orden de trabajo

Primero aclarar las discrepancias de permisos antes de ampliar el reparto de
roles. En salas, la carga y revisión humana preceden a la capa de disponibilidad;
el flujo de sugerencias depende de resolver quién puede curarlo.
Densidad mantiene el abanico como primer incremento del diseño anterior.
Las pruebas push deben preceder a cambiar mensaje, cabeceras o retirar
compatibilidad de rollback. Este orden expresa dependencias, no plazos nuevos.

## Seguridad y permisos

- [ ] Auditar y resolver las discrepancias de
      [la referencia SQL](referencia/base-de-datos.md#discrepancias-y-observaciones-abiertas):
      correo de perfiles, protección de role/karma con owner privilegiado, escritura
      directa de votos, privacidad de nota y resolución de reportes asignados.
      Verificar dueño, grants, políticas y llamadas reales antes de cerrar.
      Role/karma se aplicó en producción el 5 de noviembre de 2026 y se
      verificaron trigger, privilegios y flujos SQL con rollback; faltan pruebas
      completas de interfaz y comprobación en los demás entornos.
- [ ] Completar el alcance de capacidades: mapping/reports no representan todo
      lo que prometen verify/content/official ni el acceso del panel. Definir y
      comprobar interfaz, RLS y RPC por separado.
- [ ] Acotar al moderador por facultad si ese rol representará organizaciones
      estudiantiles. Las capacidades actuales acotan el qué en algunos puntos,
      no el dónde. Definir excepciones de lugares compartidos y administración.
- [ ] Resolver atribución oficial dinámica junto con ese alcance.
      El diseño registrado propone `student_org_name` en facultades y firma desde
      la facultad del moderador, sin inventar nombres si falta el dato.
      Quitar los respaldos contradictorios de FIC/UDP requiere tocar cliente, demo
      y SQL; no basta corregir un texto del panel.
- [ ] Aplicar y comprobar `20261105000100_pin_location_definer` en los demás
      entornos: producción ya usa DEFINER con dueño postgres. Revisar también
      otros endurecimientos de RLS/funciones, índices FK y privilegios señalados.
      No sustituir esa revisión por un GRANT masivo.
- [ ] Comprobar en el entorno las filas interiores inválidas anteriores al
      trigger. El control nuevo no corrige retrospectivamente los datos.
- [ ] Evaluar soporte de correos `@udp.cl` (además de `@mail.udp.cl`) y roles
      de `docente` y `funcionario`: revisar impacto en `handle_new_user`,
      `isUdpEmail`, RLS, capacidades y experiencia de inicio (permisos de base
      equivalentes a estudiante salvo badge/perfil).
- [ ] **Rol de confianza / organizador de eventos**: permitir que personas u
      organizaciones de confianza del campus publiquen eventos sin fricción ni
      tope corto de duración, separado de permisos de administración/moderación.

## Salas y mapeo

- [ ] Cargar y verificar salas con el importador existente, edificio por edificio,
      declarando antes sus plantas. La fuente no aporta puntos fiables y la
      verificación evita que el TTL de sala borre el trabajo.
      No marcar como completado por estar construido el importador.
- [ ] Confirmar en terreno las atribuciones/accesos dudosos conservados en
      [salas](referencia/salas.md#direcciones-y-fuentes-externas), incluidos E278,
      Biblioteca Nicanor Parra y presencia docente en Ejército 219/141.
- [ ] Contactar a quien mantiene EIT: cobertura, periodicidad, uso en producción,
      formato y condiciones de reutilización. Un JSON accesible no acredita permiso
      o contrato estable.
- [ ] **Bloque B — Flujo `Lugar → Evento → Reporte` y sugerencias de sala**
      (sobre el [flujo acordado](decisiones/arquitectura.md#flujo-acordado-todavía-pendiente)):
      - [x] Ordenar las pestañas de «Nuevo Pin» como **`Lugar` → `Evento` → `Reporte`**
        y habilitar `Lugar` para estudiantes con infraestructura sugerible (`sala`,
        `computacion`, `casino`, `ascensor`, `escalera`, `rampa`; `entrada` sigue
        solo para mod/admin). Si publica un estudiante, nace visible y social con
        plazo de 30 días (720 h) pendiente de verificación; si publica mod/admin,
        nace permanente directo. Migración lista en
        `supabase/migrations/20261224020000_student_place_suggestions.sql`
        (aplicación manual en Supabase SQL Editor).
      - [x] Corrección directa del lugar verificado por su autor, aviso agrupado a administración
        y solicitud de eliminación en Revisión. Entrada solo como lugar permanente del equipo.
        El responsable del proyecto confirmó las comprobaciones SQL de sugerencias
        y `20261224030000_verified_place_review.sql` en su entorno. Queda probar
        el flujo con cuentas de estudiante y moderación.
      - [ ] Revisar juntos el mapa y Avisos en móvil antes de rediseñar controles.
        Probar buscar una sala, cambiar de piso y volver al pin desde un aviso.
      - [ ] **Formato guiado de código de sala**: indicar al estudiante el formato
        correcto según edificio/facultad (ej. `E441.1.S101`, `SMV-03`). Cuando
        calce con un patrón conocido, autocompletar edificio, piso y dirección o
        referencia.
      - [x] **Revisión amable de sugerencias de lugar**: al entrar un `Lugar`
        pendiente (de estudiante o de admin/mod sin «Publicar como Oficial»),
        avisa a administración con enlace directo al mapa (`/mapa?pin=<id>`),
        aparece en `/admin/moderacion` y muestra tarjeta editorial de 30 días al
        publicar. Desde el pin o el panel se puede aceptar con nota amable
        opcional (conservando autoría y enviando tarjeta editorial al autor),
        quitar verificación con motivo o rechazar la sugerencia con motivo
        amable. Migración lista en
        `supabase/migrations/20261225000400_place_suggestion_flow.sql`
        (aplicación manual en Supabase SQL Editor). Queda pendiente sumar el
        formato guiado de código de sala y revisión dentro de `/admin/mapeo`.
      - [ ] **Salas y `computacion` pre-indexadas por facultad**: ofrecer en el
        alta las salas y laboratorios ya indexados de la facultad como
        «pendientes» para que quien aporte solo los ubique y confirme en terreno,
        más una opción **«Otra / sin indexar»** (para salas ocultas u oficinas
        con nombre propio en vez de código). Sugerir siempre de forma amable
        sacar **foto del cartel y del horario pegado afuera**, sin bloquear la
        publicación si no se adjunta. No mezclar aquí baños, sala libre,
        ascensor ni escalera (no pertenecen al catálogo de salas/horarios).
      - [x] **Taxonomía limpia `Lugar` / `Reporte` / `Evento` y controles de
        eventos**: separación clara de infraestructura fija en `Lugar` (17
        categorías sugeribles por estudiantes + `entrada` y `easter-egg` solo
        staff), 8 categorías efímeras en `Reporte` (`sala-libre`, `ayudantia`
        movida desde Evento, `estudio`, `food-truck`, nueva `incidencia`,
        `objeto-perdido`, `objeto-encontrado`, `otro`; `silencio` oculta del
        alta sin borrar pines antiguos) y 8 categorías en `Evento` (`charla`,
        `feria`, `taller`, `deporte-evento`, `exposicion`, `cine`, `cultura`,
        `fiesta`). Tope de duración en eventos (7 días comunidad / 60 días
        oficiales), aviso automático a administración por eventos no oficiales y
        advertencia suave + notificación juguetona/irónica si el equipo fija un
        reporte efímero. Migración lista en
        `supabase/migrations/20261225000500_taxonomy_and_event_controls.sql`
        (aplicación manual en Supabase SQL Editor).
      - [ ] **Estado temporal «Fuera de servicio» en fijos**: aviso corto sobre
        infraestructura permanente (ej. ascensor malo, impresora sin tinta,
        dispensador vacío o lab cerrado) sin borrar el pin base, evaluando si
        conviene una alerta opcional a nivel de facultad (hoy se coordina en los
        comentarios del pin).
      - Confirmación antes de publicar, pin visible/social desde ese momento y
        sin aprobación automática por reloj. Concretar caducidad/gracia y acceso
        efectivo preservando la preferencia administrativa registrada. El área no
        enlaza pines por el mero dibujo; se mantiene «solo punto» como aporte
        recomendado (en `/admin/mapeo`, evaluar botón para generar un borrador
        rápido de rectángulo sobre ese pin y ajustarlo en dos clics, apoyándose
        en `corridor.ts`; un borrador dibujado por el estudiante queda opcional).
- [ ] Completar la representación área + ficha social común: el polígono con
      código sustituye la chincheta al existir área; tocarlo abre la ficha del pin.
      Resolver asociación de salas ya existentes y trazo asistido dentro del
      alcance inicial sala/casino/computacion; mantener las exclusiones registradas. Resolver `room`/tipos de área y la propuesta
      `categories.area_kind` sin una nueva lista fija de equivalencias en UI.
      La etiqueta actual de código y el permiso servidor de mover pines **ya existen**.
- [ ] Añadir aviso no bloqueante de código de sala duplicado en el edificio,
      conservando normalización de comparación y correcciones legítimas.
- [x] Implementar el rango `floor`/`floor_to` para lugares y eventos multipiso
      (casinos de dos niveles, ascensores, escaleras, auditorios): un único pin
      social, extremos válidos sin cero, normalización automática, ocupación por
      solape de rango, insignia compacta (`S2-1`, `1-5`), aparición en cada
      planta cubierta en 2D/3D y resolución multi-nivel en rutas interiores.
      Migración lista en `supabase/migrations/20261225000200_pin_floor_range.sql`
      (aplicación manual en Supabase SQL Editor). El límite de paradas salteadas
      sigue documentado en la [decisión](decisiones/arquitectura.md#salas-geometria-y-horarios).
- [ ] Completar controles de solape edificio/edificio y exterior/edificio y el
      criterio de error para solapes de salas. La cobertura actual no detecta huecos
      por planta; definir y construir esa comprobación sin llamar exacta a la suma.
- [ ] Completar mensajes/recuperación del editor: distinguir validación inline
      de error remoto, vacío de planta con acciones y reintento público.
      La confirmación de borrado no enumera pines y el borrador no persiste en disco.
- [ ] Si se retoma alimentar demo desde exportación, definir importación explícita
      y fuente; descargar TypeScript no lo implementa.

## Densidad, orientación y descubrimiento

- [ ] Abanico para colisiones cercanas, con el umbral aproximado del diseño
      original como punto a calibrar. Mantener tamaño legible e IDs; no crear
      etiquetas DOM que compitan con los mismos clics. Agrupar no puede activar
      simultáneamente ficha del área y del pin.
- [ ] Transiciones del detalle por zoom; qué pines entran ya lo decide `pinDetail.ts`.
      No hay clustering completo por el hecho de reducir infraestructura.
- [x] Búsqueda por calle, número y alias en el mapa y solo fichas de facultad en Lugares. El mapa
      también encuentra salas por código y muestra su facultad. Revisar la
      cobertura de [direcciones](referencia/repositorio.md#directorio-de-direcciones)
      al incorporar edificios.
- [x] Lugares encuentra una sola ficha por facultad mediante cualquiera de sus
      direcciones confirmadas y permite copiar la que se buscó (FIC por Ejército
      441, Vergara 432 o Vergara 460).
- [ ] **Prioridad alta · Verificar en terreno el nuevo «Cómo llegar» unificado.**
      La arquitectura de código ya quedó reemplazada por el motor on-device
      multi-capa (`shared/utils/routing/`, `public/data/campus-walk-graph.json`,
      `navigationStore.ts` y `wayfinding/NavigationShell`, con costo $0 en APIs
      externas al retirar ORS/OSRM/`WayfinderSheet`/`IndoorRouteSheet`).
      Soporta rutas Pin-a-Pin (desde `PinDetail`, `FacultyDetail`, `MapSearch`
      y `/mapa?pin=<id>&ir=1`), entradas reales (`entrada`/`rampa`), conectores
      verticales (`ascensor`/`escalera`), atajos por áreas `Patio`, perfiles
      paralelos «A pie» / «Sin escaleras» y `externalHandoff` (Google/Apple Maps
      + Metro + guía interior) fuera del campus. **Queda pendiente la
      verificación física en terreno** desde ubicación real y entre facultades
      (especialmente eje Ejército 441 ↔ Vergara 432), comprobando accesos,
      cambios de piso, barreras y desvíos.
- [ ] Completar el inventario de accesos y edificios por facultad. Revisar
      coincidencias, orden y duplicados del buscador general con Vergara 432,
      sus ascensores, rampas, Salas de Estudio y Núcleo de Astronomía. Confirmar
      la ubicación de Estudios Generales, Admisión y laboratorios antes de guiarlos.
- [ ] **Compartir lugares y links con preview útil (WhatsApp / redes):** al
      compartir una sala, lugar o evento, incluir dirección, código de sala y
      referencias legibles — mostrando **edificio, piso y dirección real** en el
      preview y al abrir la ficha (y si ese edificio aún no tiene plano, dejar
      clara la calle/entrada). Completar las huellas de las direcciones que aún
      solo se pueden copiar.
- [ ] **Validación en terreno de ruteo accesible fino:** el nuevo motor
      on-device ya integra `entrada`/`rampa`, `ascensor`/`escalera`, rangos
      multipiso (`floor`..`floor_to`), áreas `Patio` y el grafo peatonal local
      sin depender de ORS/OSRM, y reporta honestamente cuando falta ascensor o
      rampa confirmada en lugar de inventar una ruta libre de escaleras. Queda
      pendiente completar el catastro verificado de rampas, peldaños de acceso y
      paradas reales de ascensores por edificio y validarlos físicamente en
      campus.

<a id="navegacion-interior"></a>

## Navegación interior (beta)

Implementado en la rama `navegacion`: núcleo puro, migración, carga, hoja giro
a giro con animación y cámara, edificio en 3D con pisos separables, editor
«Navegación» y microdirección. Contrato en
[base de datos](referencia/base-de-datos.md#navegacion-interior) y piezas en
[repositorio](referencia/repositorio.md#navegación-interior).

- [ ] Aplicar `20261023000000_indoor_navigation` a mano en cada entorno. Sin
      ella el cliente vuelve a la guía de tres pasos; no rompe nada.
- [ ] Cargar Vergara 432 real con el editor y cruzar códigos con
      [salas](referencia/salas.md). Cerrar exige que todas las salas del catálogo
      en V432 tengan ruta y que alguien recorra al menos cinco rutas en terreno.
      El demo usa un edificio supuesto del prototipo, no el plano real.
- [ ] Responder antes de esa carga: plano real (escalera, ascensor y lado de
      cada sala), si existe el subterráneo -1 de `V432.-1.*` y por dónde se baja,
      rampa/escalones y torniquetes de la puerta de Vergara, paso al patio hacia
      Ejército 441, número de escaleras usables, origen por defecto (GPS + calle o
      entrada a mano; hoy: GPS si ya hay ubicación, si no el primer punto
      exterior) y voz por defecto (hoy opcional).
- [ ] Medir en un teléfono de gama media: cálculo de ruta (< 5 ms; la prueba
      local lo comprueba en escritorio) y FPS de la animación y de separar pisos.
- [ ] Aplicar a mano `20261229000000_outdoor_elements` y después
      `supabase/seed/fic_exterior_piso1.sql`. Comprobar en terreno lo que va a
      ojo: escalera metálica, rampa, bancas, faroles, alturas, columnas de la
      cubierta y el reparto entre Cofradía, bicicletero e IEEE.
- [ ] Piso 1 de la FIC por dentro: no hay salas dibujadas. Falta un plano o
      fotos de pasillos por edificio.
- [ ] Conectar el túnel del bicicletero con el Pasaje sur en el grafo y hacer
      que las rutas rodeen las jardineras: hoy pueden cruzarlas.
- [ ] Editar elementos exteriores y `roof_style` desde `/admin/mapeo`; hoy solo por SQL.
- [ ] Mobiliario decorativo derivado del tipo de área (pizarra y mesas en
      salas, graderías, cubículos, torniquetes). Es lo último: no orienta solo.
- [ ] Enlace directo a una sala por código con arranque de la ruta (el plan
      proponía `/sala/<código>?ir=1`); hoy ya existe `/mapa?pin=<id>&ir=1` para
      arrancar «Cómo llegar» por pin.
- [ ] Revisar en dispositivo la hoja a la derecha en escritorio: el plan la
      quería a la izquierda, pero ahí está el buscador y la lente de plantas.
- [ ] Sidebar como índice desplegable de edificios, conservando estado útil
      para facultades sin mapeo y evitando una segunda ficha social.
- [ ] Capa pública de horarios solo después de carga/contacto/cobertura:
      ocupada, libre y sin datos. Ausencia de clase no permite pintar verde
      indiscriminadamente. La entidad sala debe sobrevivir a caída de la fuente.
      Alcance centrado en **`sala` y `computacion`**: usar los **papeles de
      horario pegados afuera** de cada puerta (foto por facultad en terreno)
      como fuente real, **docencia/EIT** como respaldo inferido donde falte
      foto, y una actualización diaria para consultar salas vacías.
- [ ] Interior como imagen de calco y capacidad de sala siguen como ideas
      fuera de fases: definir alcance cuando se retomen, sin afirmar que las
      columnas legadas o el catálogo ya resuelven el flujo.

## Onboarding, mensajes e interacción

- [x] Rediseño completo de `/mapa/tutorial` en modo práctica viva sin velo oscuro ni bloqueos: buscador fiel a `MapSearch`, `2D/3D` y selector de `Sede` funcionales de verdad, mapa arrastrable al ubicar, pestañas `Lugar · Evento · Reporte` interactivas, pin temporal protagónico («Sala libre · Piso 2») explicando vencimiento y paso a permanente, y opción «Omitir paso».
- [ ] **Ampliar `/mapa/tutorial` con salas reales y rutas interiores**: cuando las salas verificadas y los planos interiores estén cargados en las facultades, sumar una etapa con una sala real indexada y vista previa de «Cómo llegar» piso a piso (hoy la práctica usa un reporte temporal «Sala libre · Piso 2» para no prometer cobertura de salas todavía en carga).
- [x] Extender la línea visual de la bienvenida a la interfaz y unificar la tipografía en DM Sans.
      - [x] **Nuevo Pin (`CreatePinModal`) y Filtros (`FiltersPanel`)**: categorías ordenadas alfabéticamente y con iconos SVG coherentes.
      - [x] **Confirmar ubicación**: retícula en gota más fina y hoja inferior más limpia.
      - [x] **Selector de sede** en el mapa y la práctica con texto y flecha, sin logo.
      - [x] **Ajustes (idioma)**: banderas SVG de Chile y Reino Unido.
      - [x] **Avisos (`NotificationCenter`)**: actividad por fecha, filtro sin leer, acciones por aviso, preferencias y separación de la lectura administrativa.
- [x] Revisar los 29 SVG en Nuevo pin, Filtros y los marcadores a tamaño real en ambos temas. Probar el centrado de las siluetas y distinguir las categorías sin depender del color.
- [x] Mejorar el cambio entre salas y pisos en el mapa: selector vertical `FloorSelector` a la derecha en 2D (retirando `ContextLens` y el botón de separar pisos), barra compacta `IndoorTopBar` arriba en 3D con contexto de facultad/edificio y selector `Todo · S1 · 1 · 2…`, corrección del salto al piso 1 al abrir un pin de otro piso y chip de piso visible al inicio en `FacultyDetail`. Comprobar en dispositivo móvil real que no solape con controles.
- [x] **Vista despejada y revisión completa del modo 3D**: barra interior `IndoorTopBar` que reemplaza búsqueda/campana/menú y oculta el selector de sede al explorar en 3D, entrada automática en `Todo` desde zoom 16.6, losas 3D con volumen real desde piso 1 (`slabAboveSurface: true`), paleta arquitectónica neutra de alto contraste en modo claro/oscuro, ocultamiento de huellas 2D neón y cajas `"Sin definir"`, exclusión continua de OSM bajo edificios mapeados + atenuación de OSM vecinos, etiquetas de edificio sobre la losa superior y pines elevados en altura (`LabelOverlay`). Falta validar en móvil real la fluidez y los gestos de inclinación.
- [ ] **Pulido de fichas de pines, cards de facultades y hoja arrastrable (`DraggableBottomSheet`)**: revisar gestos de arrastre, transiciones entre `peek` / `compact` / `expanded` y el scroll interno, alturas en teléfonos bajos, cierre al arrastrar y consistencia visual entre `PinDetail` y `FacultyDetail`.
- [ ] **Revisión de áreas de facultad, jerarquía de edificios y paleta de mapeo**:
      volver a revisar todos los perímetros trazados en todas las facultades;
      la atenuación de edificios OSM exteriores y la paleta sobria de los
      edificios mapeados en `/mapa` ya quedaron aplicadas, pero falta recorrer y
      completar el trazado de las demás facultades del campus.
- [ ] **Modelado detallado de Biblioteca Nicanor Parra (`biblioteca`) y Ciencias Sociales y Humanidades (`ciencias-sociales`)**:
      reemplazar el edificio único heredado de «Pisos rápidos» (hoy conservado
      con limpieza mínima de metadatos en `supabase/seed/campus_centro_geometria_limpia.sql`
      para no romper `libraryFacades.ts` ni pines activos) por planos interiores
      reales (`-5` a `6` en BNP y `-3` a `6` en FCSH: hall, casino `-1/-2`,
      auditorio, salas, terraza piso 6) y separación arquitectónica Vergara 324 ↔
      casona Ejército 333 manteniendo sincronizadas las fachadas 3D.

- [x] Integrar el acceso a `/mapa/tutorial` en la última lámina de bienvenida.
      Omitir lleva directo al mapa para evitar dos decisiones seguidas. Ajustes
      conserva ambos accesos y la práctica mantiene la capa `shared/ui/Guia`.
- [ ] Coordinar las ayudas contextuales del mapa y la futura guía de facultad.
      Wayfinder no sustituye esa guía. La bienvenida espera al setup de perfil.
- [ ] Explicar plazos/caducidad, beneficios de verificar y causas de restricciones
      durante creación/edición; conservar Exterior y permisos reales al concretar
      qué campos serán obligatorios.
- [ ] Educación de karma con motivo y preguntas frecuentes. Verificar ya genera
      aviso de permanencia/+25; no significa que todo cambio de karma esté explicado.
- [ ] Estado sin conexión con explicación y política de escritura/solo lectura.
      La caché de teselas no implementa por sí sola este comportamiento.
- [ ] Cerrar literales ES/EN restantes en `mapping` y formularios secundarios (`UpdatePrompt`, `IndoorFields` y `WayfinderSheet` ya quedaron cubiertos). `check:i18n` comprueba catálogos, no cobertura JSX.
- [ ] Búsqueda de texto completo y tags en foro.
- [ ] **Archivo e historial de eventos pasados (idea futura, evaluar costo de almacenamiento)**:
      conservar eventos terminados junto con sus comentarios y métricas para que
      no desaparezcan al expirar, mostrar en el perfil un contador de eventos a
      los que asistió cada persona y permitir confirmar/desmarcar asistencia real
      después del evento (los reportes efímeros pueden seguir expirando; los
      eventos justifican historial). Evaluar con la universidad el impacto en
      almacenamiento de fotos/filas antes de implementarlo.
- [ ] Moderación con IA conserva la propuesta anterior: proveedor principal y
      respaldo, evaluación de falsos positivos y cola humana; necesita definición
      de alcance y verificación propia.
- [ ] Pruebas E2E y escenarios de integración real; no equivalen a la suite
      unitaria con dobles.

<a id="push-y-operacion"></a>

## Push y operación

- [ ] Verificar aplicación efectiva de migraciones, jobs, logs HTTP, preferencias,
      cola, recepción y toque en dispositivos. Registrar resultado/fecha/entorno,
      sin presentar el mensaje de commit como prueba actual.
- [ ] Configurar `VAPID_SUBJECT` con contacto propio y probar iPhone.
      El respaldo actual sigue siendo el registrado; no se cambió en este trabajo.
- [ ] Diseñar/probar TTL por tipo y `Topic` conservando el criterio de no bajar
      urgencia sin prueba de dispositivo.
- [ ] Resolver memoria de endpoints caducados y comunicación al cliente, sin
      identificar dispositivos por User-Agent.
- [ ] Tras verificación de dispositivo, evaluar pasar VAPID como cadena a
      `applicationServerKey` y simplificar conversión; comprobar primero formato
      base64url y compatibilidad, no retirar los respaldos a ciegas.
- [ ] Decidir cuándo deja de ser necesario el rollback antes de retirar
      `p_old_endpoint` heredado, mensajes legacy y tarjeta de migración ausente.
      Valorar diagnóstico con evidencia de uso y coste, no por una cifra de líneas.
- [ ] Medir CPU/volumen de difusión y la relación concurrencia/lease/cierre.
      Los presupuestos de código no son throughput medido.
- [ ] Revisar la espera sin timeout propio de `registration.update()` y su
      comportamiento real ante red/instalación fallida. Recargar no acredita relevo.
- [x] Reducir `public/fic.png` (`2560×1707`, 5,67 MB → `800×533`, ~936 KB) sin pérdida visual perceptible; sigue excluida del precache hasta decidir si conviene incluirla.
- [ ] Definir/programar poda del registro de actividad si se requiere.
      `prune_activity_log` no se ejecuta automáticamente por existir.

El detalle de operación y rollback está en [despliegue](guias/despliegue.md), no
en una lista de fases cerradas. El experimento de payload puro retirado y los
diagnósticos anteriores permanecen accesibles desde [decisiones push](decisiones/notificaciones-push.md).

<a id="infraestructura"></a>

## Infraestructura

- [ ] Ejecutar el plan de migración y escala campus a arquitectura híbrida
      Cloudflare + Supabase (dominio definitivo `mapa.udp.cl`, `udp-map-web`,
      R2 y `udp-map-ops` con Queues, Fases 0–4) según la decisión registrada en
      [infraestructura Cloudflare](decisiones/infraestructura-cloudflare.md).

## Administración

- [x] Rediseño completo del panel de administración (`/admin`) para escritorio y móvil, con foco especial en teléfono (navegación agrupada de 7 secciones, barra inferior móvil, hoja «Más», pestañas con subrayado rojo UDP, tablas/rejillas equilibradas y legibilidad), siguiendo la línea editorial limpia de la bienvenida.
- [ ] Rediseño visual del editor `/admin/mapeo` acorde a la nueva línea estética del mapa (ahora se priorizó la funcionalidad 2D/3D, borradores automáticos y puerta arrastrable).

## Deuda local sin corrección incidental

- [x] Alineados datos demo (`ingenieria` y nombre oficial de carrera), `theme-color` (`#d1232a` en `index.html` y manifiesto) y declaraciones de variables en `vite-env.d.ts` (ver [referencia](referencia/repositorio.md#desajustes-locales-conservados)).
- [ ] Revisar el límite de 300 pines y la deduplicación parcial del importador
      antes de tratar sus resultados como inventario completo de una facultad.

## Criterio para cerrar

Cerrar exige implementación y comprobación del alcance declarado. Separar
pendientes de código, trabajo humano y pruebas remotas evita confundirlos.
No se reabren rótulos antiguos sin definición de terminado, como «AA final»:
si se retoman, se escribe el criterio concreto. Las decisiones cerradas y sus
motivos siguen en los destinos enlazados, no en casillas repetidas del roadmap.
