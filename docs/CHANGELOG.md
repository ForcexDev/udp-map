## 1.0.0-alpha.2 — 2026-12-10

- Las tarjetas de **Eventos** ahora muestran la foto o afiche de portada del evento (con contador si hay varias), se agregó un filtro por facultad (con «Todas las facultades» por defecto) y en **Perfil** la pestaña `Reportes` pasa a llamarse `Pines` porque reúne lugares, eventos y reportes creados. El modo demo incluye fotos locales realistas en `public/demo/` (excluidas del precache PWA).

- Eventos rediseñado con el estilo editorial de Avisos, Foro, Perfil y Administración (tarjetas limpias con icono de categoría, pestañas de rango arriba de `En vivo ahora` con conteo por sección y sin doble línea divisoria, calendario con mes bien escrito y lista de asistentes con avatar). Además, ahora pide iniciar sesión a invitados y avisa si falla el RSVP, notifica si un enlace `?event=` ya expiró, permite a administración ver «Quién va», agrupa correctamente los eventos de varios días al filtrar por fecha y reparte los eventos demo en distintas fechas para probar los filtros.
- Nuevo icono de puesto/stand para la categoría `Feria` en mapa, Nuevo Pin, Filtros, Perfil y Eventos.
- Perfil rediseñado con el estilo editorial de Avisos, Foro y Administración: cabecera con icono de carrera y facultad en dos líneas, tarjetas limpias con icono de categoría SVG en `Reportes` (con enlace real desde el contador de comentarios al mapa), margen derecho cómodo en `Karma` de `Clasificación`, insignias sin cajas pesadas y modal de edición más simple.
- El diálogo para reportar contenido (en pines, foro y comentarios) se renovó con el mismo estilo limpio de Avisos y Administración. En móvil, el título del canal del foro se muestra completo y el hilo abre a pantalla completa.
- Foro rediseñado con el lenguaje limpio de Avisos y Administración: lista abierta con separadores finos, canales sin recortar en escritorio, pestañas de orden integradas, selector de canal desde el título en móvil y vista de hilo sin cajas anidadas.
- Puedes encontrar una facultad por sus distintas direcciones y copiar la que buscaste.
- Lugares vuelve a agrupar las fichas de facultad por sede. Copiar la dirección tiene un botón propio. El buscador del mapa reconoce «sala de estudio» y «Vergara 432 SE».
- DM Sans se usa en toda la interfaz. Ajustes aprovecha mejor la altura del teléfono y conserva el desplazamiento cuando hace falta.
- El mapa y Lugares permiten buscar por calle, número y siglas. Al buscar una calle, las direcciones se ordenan por número. Si falta ubicar el edificio exacto, puedes copiar la dirección.
- Los avisos nuevos en Android usan la silueta del mapa plegado en la barra de estado.
- Avisos reúne la actividad por día y permite ver solo lo que falta leer. Los comentarios y respuestas muestran el avatar cuando está disponible. Marcar todos como leídos conserva los avisos de administración.
- El buscador y los accesos de Ayuda y Administración en Ajustes tienen un diseño más sencillo.
- Puedes corregir tus lugares verificados sin perder la autoría. Administración recibe un aviso interno y revisa las solicitudes para retirarlos. Solo moderadores y administradores pueden registrar entradas como lugares permanentes.
- En «Nuevo pin» ahora aparecen las pestañas `Lugar → Evento → Reporte` y los estudiantes pueden sugerir lugares de infraestructura (`sala`, `computacion`, `casino`, `ascensor`, `escalera`, `rampa`) con vigencia de 30 días pendiente de verificación.
- Rediseño del panel de administración con papel y tinta de la bienvenida y acentos en rojo UDP: 7 secciones agrupadas (`Resumen` con pestañas Estado/Actividad, `Revisión`, `Difusión`, `Usuarios`, `Contenido` con Pines/Facultades, `Ajustes` y `Mapeo` a ancho completo), barra inferior y hoja compacta «Más» en móvil.
- Al fijar o mover un pin, el botón de ubicación sube al borde superior, el marcador central es más fino y la tarjeta inferior aclara la acción sin repetir el icono.
- Categorías ordenadas alfabéticamente al publicar y en filtros, selector de idioma con banderas SVG de Chile y Reino Unido, duración extendida para salas de computación y aviso claro cuando una facultad aún no tiene plantas cargadas.
- La bienvenida ilustrada permite avanzar y volver, y siempre muestra la lámina final del perrito: si ya instalaste la app, te avisa que ya la tienes instalada junto al acceso a la práctica guiada.
- Desde Administración > Usuarios ya puedes editar nombre, facultad, carrera y año de ingreso de cada cuenta, y en Ajustes simular la selección de facultad (con vuelo en el mapa), el inicio de sesión y la bienvenida sin tocar tu perfil.
- La cabecera de facultad y biblioteca muestra el nombre completo en móvil sin quedar recortada por los botones de acción.
- El inicio de sesión y la elección de facultad ahora avisan claramente si falla la conexión o se rechaza el correo, sin perder el perfil ya cargado al renovar la sesión.
- Rediseño de «Sobre nosotros» con el perrito y el estilo visual de la bienvenida, lista limpia del equipo y acceso rápido para repetir el recorrido.
- Nuevo icono de UDP Map (plano plegado más limpio, presente en «Sobre nosotros» y retirado del selector de sede), marca visible en modo oscuro y cierre de sesión más compacto en Ajustes.
- Los comentarios de los pines muestran el avatar, la fecha y las acciones como en el foro.
- Botones con tamaños uniformes en toda la aplicación y respuesta suave al pulsarlos
- Navegación con teclado más clara: todos los controles muestran el foco
- Mejor compatibilidad con lectores de pantalla en botones, formularios y avisos
- Paneles y listas con más aire entre elementos y entradas animadas sutiles
- Si tu sistema pide reducir el movimiento, la aplicación desactiva las animaciones decorativas
- El tutorial del mapa ya no se traba al elegir la facultad: la lista se desplaza sola hasta ella

## 1.0.0-alpha.1 — 2026-11-18

- Nueva tipografía, más amable y legible, que carga desde la propia aplicación
- Nombres de calles y lugares un poco más pequeños para despejar el mapa
- El botón para ubicarte en el mapa ya no queda oculto bajo la búsqueda en iPhone
- La barra de navegación inferior ya no aparece cortada en la aplicación instalada en iPhone

## 0.8.0 — 2026-11-04

- Navegación interior más sencilla: colores suaves, controles estables y reproducción limitada a 30 FPS que se pausa al ocultar la pestaña
- Cámara interior corregida y vista despejada de marcadores y plantas superiores durante el recorrido
- La navegación interior oculta los edificios del mapa que tapaban la vista 3D
- Elige un punto de partida para navegar aunque no tengas ubicación activada
- Ajuste de la altura de la aplicación al abrirla en iOS para evitar espacio vacío bajo la navegación
- "Cómo llegar" giro a giro hasta la puerta de la sala en los edificios con interior mapeado (beta)
- Una figura recorre la ruta, la cámara la sigue y el selector cambia solo de piso al subir
- Ruta sin escaleras real por ascensor, y microdirección de la sala en su ficha
- Botón para separar los pisos de un edificio en 3D

## Anteriores a 0.8.0

- Rediseño integral de la interfaz con estética cálida, bordes suaves y mejor legibilidad
- Nueva Lente Contextual sobre el mapa para filtrar edificio y planta sin tapar la vista
- Selector de pisos adaptable con controles de carrusel cuando desborda el ancho
- Nueva guía al pulsar "Cómo llegar", con pasos de acceso y planta y opción "Sin escaleras"
- Cabecera de facultad reorganizada en dos filas desahogadas para evitar choques de botones
- Barra de navegación inferior más limpia y botón central directo para publicar en el mapa
- Píldoras de salas en el mapa con código tabular de lectura rápida
- Tus eventos marcados ahora aparecen en tu perfil
- El buscador encuentra salas por código, edificio o número
- Puedes ver el perfil de quien va a tu evento
- Te avisamos cuando verifican tu publicación o alguien la comenta
- Los avisos del panel ahora pueden llevarte al pin del que hablan
- Actualizar espera la preparación del worker y reduce las recargas prematuras
- Al marcar asistencia a un evento se te dice que quien organiza verá tu nombre
- Centro de avisos rehecho: agrupados por día, más legibles y con "Vaciar todo"
