<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme-hero-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/readme-hero-light.png" />
  <img alt="UDP Map — El mapa colaborativo del campus de la Universidad Diego Portales" src="docs/assets/readme-hero-light.png" width="100%" />
</picture>

<br />

![React 19](https://img.shields.io/badge/React-19-171719?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript 5.7](https://img.shields.io/badge/TypeScript-5.7-171719?style=flat-square&logo=typescript&logoColor=3178C6)
![Vite 6](https://img.shields.io/badge/Vite-6-171719?style=flat-square&logo=vite&logoColor=646CFF)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-171719?style=flat-square&logo=tailwindcss&logoColor=06B6D4)
![MapLibre GL 5](https://img.shields.io/badge/MapLibre_GL-5-171719?style=flat-square&logo=maplibre&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres_%2B_RLS-171719?style=flat-square&logo=supabase&logoColor=3ECF8E)
![TanStack Query 5](https://img.shields.io/badge/TanStack_Query-5-171719?style=flat-square&logo=reactquery&logoColor=FF4154)
![Zustand 5](https://img.shields.io/badge/Zustand-5-171719?style=flat-square)
![Vitest 3](https://img.shields.io/badge/Vitest-3-171719?style=flat-square&logo=vitest&logoColor=6E9F18)
![Node.js 24](https://img.shields.io/badge/Node.js-24-171719?style=flat-square&logo=nodedotjs&logoColor=5FA04E)
![PWA](https://img.shields.io/badge/PWA-Instalable-d1232a?style=flat-square)
![Idiomas](https://img.shields.io/badge/i18n-ES_%2F_EN-374151?style=flat-square)
![Licencia AGPL-3.0](https://img.shields.io/badge/Licencia-AGPL--3.0-d1232a?style=flat-square)

<p>
  <a href="#qué-incluye"><strong>Qué incluye</strong></a> ·
  <a href="#inicio-rápido"><strong>Inicio rápido</strong></a> ·
  <a href="#arquitectura"><strong>Arquitectura</strong></a> ·
  <a href="#validación"><strong>Validación</strong></a> ·
  <a href="#contribuir"><strong>Contribuir</strong></a> ·
  <a href="#documentación"><strong>Documentación</strong></a> ·
  <a href="#licencia"><strong>Licencia</strong></a>
</p>

</div>

---

**UDP Map** es una aplicación web instalable hecha por estudiantes de la **Universidad Diego Portales** para ubicarse en las sedes **Centro**, **República** y **Huechuraba**. Permite encontrar facultades por calle, número o alias, consultar salas y pisos, enterarse de avisos y eventos del campus, y conversar en el foro de cada facultad.

- **Sin cuenta para explorar:** cualquier persona puede abrir el mapa, buscar direcciones o filtrar por planta y categoría; iniciar sesión con `@mail.udp.cl` habilita publicar, votar, comentar y confirmar asistencia.
- **Modo demo sin backend:** sin variables de Supabase, arranca en memoria con usuarios de prueba (`Estudiante Demo` y `Admin Demo`), fotos locales y datos del campus para desarrollar o probar cambios sin tocar la base real.
- **Autorización en el servidor:** ocultar un botón nunca protege un endpoint; los permisos efectivos viven en Postgres mediante RLS, privilegios SQL y funciones RPC `security definer`.

> Proyecto comunitario independiente · Sin afiliación oficial con la Universidad Diego Portales.

## Qué incluye

| Módulo | Qué puedes hacer |
| --- | --- |
| **Mapa** | Buscar salas, facultades y direcciones; alternar vista 2D/3D, filtrar por categoría o planta y abrir fichas de cada edificio |
| **Pines** | Publicar sugerencias de lugar, eventos o reportes con hasta 5 fotos, votos, comentarios en hilo y caducidad automática |
| **Eventos** | Agenda `En vivo` y próximos, filtro por facultad y fecha, salto desde calendario, portadas, programa por bloques y RSVP |
| **Foro** | Tablón general y canales por facultad, hilos fijados u oficiales, votos, respuestas y denuncias |
| **Perfil** | Pines propios, eventos marcados, insignias, clasificación por karma y edición de carrera/facultad |
| **Avisos y Push** | Bandeja agrupada por día, preferencias por tipo y notificaciones Web Push (iOS, Android y escritorio) |
| **Administración** | Resumen operativo, cola de revisión, gestión de usuarios/roles/capacidades, difusión y editor de mapeo interior |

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

> Para conectar un proyecto real de Supabase, Google OAuth y Web Push, consulta las guías de [desarrollo](docs/guias/desarrollo.md) y [despliegue](docs/guias/despliegue.md). Nunca subas `.env` ni claves privadas al repositorio.

## Arquitectura

```text
src/
├── app/            # Arranque, rutas, Layout y proveedor de React Query
├── features/       # Módulos por dominio (map, pins, events, forum, profile,
│   │               # notifications, moderation, admin, mapping, wayfinding, auth)
│   ├── api.ts      # Acceso a datos (Supabase + respaldo en demoStore)
│   ├── use*.ts     # Hooks de estado remoto (React Query)
│   └── *.tsx       # Pantallas, modales y hojas
└── shared/         # Componentes base, stores globales, i18n, datos y tipos
supabase/
├── migrations/     # Historial SQL incremental (aplicación manual en SQL Editor)
├── schema/         # baseline.sql para reconstruir la base desde cero
├── seed/           # Datos semilla del campus
└── functions/      # Edge Functions (p. ej. send-push)
```

Cada dominio cubre `supabase === null` para mantener operativo el modo demo sin backend. Los cambios de esquema se acompañan siempre de migración nueva, actualización de `supabase/schema/baseline.sql` y `docs/referencia/base-de-datos.md`.

## Validación

Los mismos chequeos que corren en [CI](.github/workflows/ci.yml) y antes de cerrar un cambio:

```bash
npm run check:i18n   # Catálogos ES/EN sincronizados
npm run lint         # ESLint en todo el repositorio
npm run typecheck    # TypeScript estricto
npm test             # Suite de pruebas en Vitest
npm run build        # Build de producción + PWA
```

Detalles adicionales en la guía de [validación](docs/guias/validacion.md).

## Contribuir

Se aceptan aportes de estudiantes y de la comunidad: desde corregir una dirección o un código de sala hasta mejorar flujos, traducciones o accesibilidad.

1. Revisa el [plan vivo](docs/ROADMAP.md) para elegir un pendiente.
2. Lee [CONTRIBUTING.md](CONTRIBUTING.md) y las reglas del repositorio en [CLAUDE.md](CLAUDE.md).
3. Abre un Pull Request con cambios acotados y capturas si tocas interfaz.

## Documentación

- [Índice documental](docs/README.md) — orientación general de guías y referencias
- [Plan vivo](docs/ROADMAP.md) — pendientes y decisiones abiertas
- [Referencia del repositorio](docs/referencia/repositorio.md) — responsabilidades y rutas
- [Base de datos](docs/referencia/base-de-datos.md) — esquema, RLS, RPC y discrepancias
- [Salas y direcciones](docs/referencia/salas.md) — convenciones y fuentes externas
- [Registro de cambios](docs/CHANGELOG.md) — novedades por versión

## Licencia

Distribuido bajo la licencia [GNU AGPL-3.0](LICENSE).

Puedes ver, usar, estudiar, modificar y compartir el código. Si publicas una versión modificada o la ejecutas como servicio en línea, debes mantenerla abierta bajo la misma licencia AGPL-3.0, indicar los cambios realizados y conservar la atribución original.
