<div align="center">

<img alt="UDP Map — El mapa colaborativo del campus de la Universidad Diego Portales" src="docs/assets/readme-hero-light.png" width="100%" />

<br />

![React 19.3](https://img.shields.io/badge/React-19.3-171719?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript 7.1](https://img.shields.io/badge/TypeScript-7.1-171719?style=flat-square&logo=typescript&logoColor=3178C6)
![Vite 8.4](https://img.shields.io/badge/Vite-8.4-171719?style=flat-square&logo=vite&logoColor=646CFF)
![Tailwind CSS 4.3](https://img.shields.io/badge/Tailwind_CSS-4.3-171719?style=flat-square&logo=tailwindcss&logoColor=06B6D4)
![MapLibre GL 6.23](https://img.shields.io/badge/MapLibre_GL-6.23-171719?style=flat-square&logo=maplibre&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres_%2B_RLS-171719?style=flat-square&logo=supabase&logoColor=3ECF8E)
![TanStack Query 5](https://img.shields.io/badge/TanStack_Query-5-171719?style=flat-square&logo=reactquery&logoColor=FF4154)
![React Router 7](https://img.shields.io/badge/React_Router-7-171719?style=flat-square&logo=reactrouter&logoColor=CA4245)
![Zustand 5](https://img.shields.io/badge/Zustand-5-171719?style=flat-square)
![vite-plugin-pwa 2](https://img.shields.io/badge/vite--plugin--pwa-2.0-171719?style=flat-square)
![Vitest 5.1](https://img.shields.io/badge/Vitest-5.1-171719?style=flat-square&logo=vitest&logoColor=6E9F18)
![Oxlint 1](https://img.shields.io/badge/Oxlint-1-171719?style=flat-square)
![Node.js 24](https://img.shields.io/badge/Node.js-24-171719?style=flat-square&logo=nodedotjs&logoColor=5FA04E)
![PWA](https://img.shields.io/badge/PWA-Instalable-d1232a?style=flat-square)
![Idiomas](https://img.shields.io/badge/i18n-ES_%2F_EN-374151?style=flat-square)
![Licencia AGPL-3.0](https://img.shields.io/badge/Licencia-AGPL--3.0-d1232a?style=flat-square)

<p>
  <a href="#qué-incluye"><strong>Qué incluye</strong></a> ·
  <a href="#roles-y-permisos"><strong>Roles</strong></a> ·
  <a href="#arquitectura"><strong>Arquitectura</strong></a> ·
  <a href="#inicio-rápido"><strong>Inicio rápido</strong></a> ·
  <a href="#validación"><strong>Validación</strong></a> ·
  <a href="#estado-actual"><strong>Estado actual</strong></a> ·
  <a href="#contribuir"><strong>Contribuir</strong></a> ·
  <a href="#documentación"><strong>Documentación</strong></a> ·
  <a href="#licencia"><strong>Licencia</strong></a>
</p>

</div>

---

**UDP Map** es una aplicación web instalable hecha por estudiantes de la **Universidad Diego Portales** para ubicarse en las sedes **Centro**, **República** y **Huechuraba**. Permite encontrar facultades por calle, número o alias, consultar salas y pisos, enterarse de avisos y eventos del campus, y conversar en el foro de cada facultad.

- **Sin cuenta para explorar:** cualquier persona puede abrir el mapa, buscar direcciones o filtrar por planta y categoría; iniciar sesión con `@mail.udp.cl` habilita publicar, votar, comentar y confirmar asistencia.
- **Modo demo sin backend:** sin variables de Supabase, arranca en memoria con usuarios de prueba (`Estudiante Demo` y `Admin Demo`), fotos locales y datos del campus (incluido un edificio de ejemplo para probar «Cómo llegar» interior).
- **Autorización en el servidor:** ocultar un botón nunca protege un endpoint; los permisos efectivos viven en Postgres mediante RLS, privilegios SQL y funciones RPC `security definer`.

## Qué incluye

### Campus y navegación

| Módulo | Qué ofrece |
| --- | --- |
| **Mapa (`map`)** | MapLibre GL en 2D/3D, selector vertical de plantas en 2D (`FloorSelector`) y barra compacta en 3D (`IndoorTopBar`), recorte de sede, fichas de facultad con galerías HD y tutorial guiado en `/mapa/tutorial` |
| **Lugares y direcciones (`places`)** | Directorio por sede con 29 direcciones (incluye las 27 del plano Guía UDP 2026), búsqueda sin tildes por calle, número, código o alias y copiado rápido |
| **Rutas interiores (`wayfinding`)** | Guía giro a giro Pin-a-Pin on-device (`NavigationShell`) que combina calle OSM local y grafo interior `nav_nodes` / `nav_edges` (opción sin escaleras, vista 3D por planta y reproducción animada) |
| **Editor interior (`mapping`)** | Herramienta de escritorio en `/admin/mapeo` para trazar edificios, plantas, áreas, ascensores/escaleras, puertas y el grafo de navegación con validación y deshacer (`Ctrl+Z`) |

### Comunidad

| Módulo | Qué ofrece |
| --- | --- |
| **Pines (`pins`)** | Flujo `Lugar` → `Evento` → `Reporte` con hasta 5 fotos, votos, favoritos, comentarios en hilo (1 nivel visible), caducidad automática y edición/solicitud de eliminación para lugares verificados |
| **Eventos (`events`)** | Agenda `En vivo` y próximos, filtro por facultad (`Todas las facultades`) y fecha, salto desde calendario, portadas, programa por bloques y RSVP |
| **Foro (`forum`)** | Tablón general y canales por facultad, hilos fijados u oficiales, votos, respuestas y denuncias |
| **Perfil (`profile`)** | Pines creados (con salto directo a comentarios en el mapa), eventos marcados, insignias, clasificación por karma y edición de nombre, carrera y facultad |
| **Moderación (`moderation`)** | Denuncias sobre pines, comentarios o hilos y cola de revisión de sugerencias y solicitudes de eliminación |

### Cuenta, avisos y operación

| Módulo | Qué ofrece |
| --- | --- |
| **Autenticación (`auth`)** | Acceso con Google OAuth restringido a `@mail.udp.cl`, onboarding de facultad/carrera y simulación en modo demo |
| **Avisos y Push (`notifications`)** | Bandeja agrupada por día, preferencias por tipo y notificaciones Web Push (iOS, Android y escritorio) mediante cola en Postgres |
| **Administración (`admin`)** | Panel `/admin` con **Resumen** (Estado y Actividad), **Revisión**, **Contenido** (Pines y Facultades), **Usuarios** (roles, capacidades y edición de perfil), **Difusión**, **Mapeo** y **Ajustes** (autotest y vista previa de inicio) |
| **Identidad y PWA (`about`)** | Bienvenida ilustrada en 6 láminas (con instalación según dispositivo), diálogo «Sobre nosotros», tema claro/oscuro, i18n ES/EN y soporte de actualización en segundo plano |

## Roles y permisos

El control visual vive en `src/features/auth/permissions.ts` (`can()`) y el control real en las políticas RLS, privilegios SQL y funciones RPC del servidor.

| Rol | Qué puede hacer |
| --- | --- |
| **Invitado** (`guest`) | Explorar el mapa, buscar lugares y salas, leer pines, eventos y foro sin iniciar sesión |
| **Estudiante** (`student`, `@mail.udp.cl`) | Publicar reportes, eventos y sugerencias de lugar (30 días pendientes de verificación), votar, comentar, marcar favoritos, hacer RSVP, publicar en el foro y denunciar contenido |
| **Moderador** (`moderator`) | Además: verificar o desverificar lugares, extender plazos, mover pines, marcar publicaciones oficiales y usar capacidades asignadas (`mapping`, `reports`, `verify`, `content`, `official`) |
| **Administrador** (`admin`) | Acceso completo a `/admin`: gestión de usuarios, roles, capacidades y perfiles, resolución de reportes, difusión, registro de actividad, mapeo interior y estadísticas Web Push |

> El panel `/admin` actual restringe su acceso de interfaz a `admin`. Algunos alcances finos de `moderator_capabilities` siguen en evolución; el contrato real y sus diferencias abiertas están en [base de datos](docs/referencia/base-de-datos.md#roles-y-capacidades).

## Arquitectura

```mermaid
flowchart LR
  PWA["App React + PWA · Vite / MapLibre GL"] -->|"Lecturas, RPC y Realtime"| SB["Supabase · Postgres + RLS + Storage"]
  PWA -.->|"Sin variables .env"| DEMO["Modo demo en memoria · demoStore"]
  SB -->|"Cola de entregas"| PUSH["Edge Function · send-push"]
  SB -->|"Cola de limpieza"| GC["Edge Function · storage-gc"]
```

```text
src/
├── app/            # Arranque, rutas, Layout y proveedor de React Query
├── features/       # 13 dominios (about, admin, auth, events, forum, map,
│   │               # mapping, moderation, notifications, pins, places,
│   │               # profile, wayfinding)
│   ├── api.ts      # Acceso a datos (Supabase + respaldo en demoStore)
│   ├── use*.ts     # Hooks de estado remoto (React Query)
│   └── *.tsx       # Pantallas, modales y hojas
└── shared/         # Componentes base, stores globales, i18n, datos y tipos

supabase/
├── migrations/     # 52 migraciones SQL incrementales (aplicación manual)
├── schema/         # baseline.sql para reconstruir la base desde cero
├── seed/           # Datos semilla del campus
└── functions/      # Edge Functions: send-push, storage-gc y utilidades _shared
```

### Stack principal

| Capa | Librerías y versiones |
| --- | --- |
| **UI y rutas** | React 19.3, React Router 7.18, Tailwind CSS 4.3, Radix UI, Lucide React 1.97 |
| **Mapa 2D/3D** | MapLibre GL 6.23 (con worker externo), OpenFreeMap y grafo peatonal OSM local |
| **Estado y datos** | Supabase JS 2.121, TanStack Query 5.109, Zustand 5.1, i18next 27 / react-i18next 18 |
| **Build, PWA y calidad** | Vite 8.4 (Rolldown), vite-plugin-pwa 2.0 (Workbox 7.4), TypeScript 7.1, Vitest 5.1, Oxlint 1, Prettier 3.10 |

Cada dominio contempla `supabase === null` para mantener operativo el modo demo sin backend. Cualquier cambio de esquema requiere migración nueva, actualización de `supabase/schema/baseline.sql` y `docs/referencia/base-de-datos.md`.

## Inicio rápido

Requiere **Node.js 24** (la misma versión que ejecuta CI).

```bash
git clone https://github.com/ForcexDev/udp-map.git
cd udp-map
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
npm run dev
```

Abre `http://localhost:5173`. **Sin variables de Supabase**, la aplicación inicia automáticamente en **modo demo**.

> Para conectar un proyecto real de Supabase, Google OAuth y Web Push, revisa las guías de [desarrollo](docs/guias/desarrollo.md) y [despliegue](docs/guias/despliegue.md). Nunca subas `.env` ni claves privadas al repositorio.

## Validación

Los mismos chequeos que corren en [CI](.github/workflows/ci.yml) y antes de cerrar un cambio:

```bash
npm run check:i18n   # Catálogos ES/EN sincronizados
npm run lint         # oxlint en todo el repositorio
npm run typecheck    # TypeScript estricto
npm test             # Suite de pruebas en Vitest
npm run build        # Build de producción + PWA
```

Detalles adicionales en la guía de [validación](docs/guias/validacion.md).

## Estado actual

- **Operativo en código y modo demo:** mapa, búsqueda de direcciones, flujo `Lugar` → `Evento` → `Reporte`, eventos con portadas y RSVP, foro, perfil con karma/insignias, avisos + push, panel `/admin`, editor interior y bienvenida/práctica guiada.
- **Dependiente de datos cargados:** los perímetros de facultad viven solo en Postgres (`polygon: null` significa «sin trazar»). Las rutas interiores giro a giro se activan únicamente en edificios con plantas y grafo (`nav_nodes` / `nav_edges`) cargados; en modo demo solo **Vergara 432** incluye datos de ejemplo.
- **Límites conocidos del modo demo:** simula sesiones, fotos locales y datos en memoria, sin persistencia real ni paridad completa de autorización del servidor.
- **En el roadmap:** formato guiado y revisión amable de códigos de sala, carga masiva verificada de salas por edificio, abanico para pines cercanos, endurecimiento de capacidades por facultad y evaluación de correos `@udp.cl`.

## Contribuir

Se aceptan aportes de estudiantes y de la comunidad: desde corregir una dirección o un código de sala hasta mejorar flujos, traducciones o accesibilidad.

1. Revisa el [roadmap](docs/ROADMAP.md) para elegir un pendiente.
2. Lee [CONTRIBUTING.md](CONTRIBUTING.md) y las reglas del repositorio en [CLAUDE.md](CLAUDE.md).
3. Abre un Pull Request con cambios acotados y capturas si tocas interfaz.

## Documentación

- [Índice documental](docs/README.md) — orientación general de guías y referencias
- [Roadmap](docs/ROADMAP.md) — pendientes y decisiones abiertas
- [Referencia del repositorio](docs/referencia/repositorio.md) — rutas, módulos y responsabilidades
- [Base de datos](docs/referencia/base-de-datos.md) — esquema, RLS, RPC y discrepancias
- [Salas y direcciones](docs/referencia/salas.md) — convenciones y fuentes externas
- [Notificaciones](docs/referencia/notificaciones.md) y [PWA](docs/referencia/pwa.md) — push, sesiones y actualización
- [Registro de cambios](docs/CHANGELOG.md) — novedades por versión

## Licencia

Distribuido bajo la licencia [GNU AGPL-3.0](LICENSE).

Puedes ver, usar, estudiar, modificar y compartir el código. Si publicas una versión modificada o la ejecutas como servicio en línea, debes mantenerla abierta bajo la misma licencia AGPL-3.0, indicar los cambios realizados y conservar la atribución original.
