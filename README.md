<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme-hero-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/readme-hero-light.svg" />
  <img alt="UDP Map — El mapa colaborativo de la Universidad Diego Portales" src="docs/assets/readme-hero-light.svg" width="100%" />
</picture>

<br />

![React 19](https://img.shields.io/badge/React-19-171719?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-171719?style=flat-square&logo=typescript&logoColor=3178C6)
![MapLibre](https://img.shields.io/badge/MapLibre_GL-5-171719?style=flat-square&logo=maplibre&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres_%2B_RLS-171719?style=flat-square&logo=supabase&logoColor=3ECF8E)
![PWA](https://img.shields.io/badge/PWA-Instalable-c62030?style=flat-square)
![Licencia](https://img.shields.io/badge/Licencia-MIT-374151?style=flat-square)

<p>
  <a href="#vistas"><strong>Vistas</strong></a> ·
  <a href="#qué-incluye"><strong>Qué incluye</strong></a> ·
  <a href="#inicio-rápido"><strong>Inicio rápido</strong></a> ·
  <a href="#arquitectura"><strong>Arquitectura</strong></a> ·
  <a href="#contribuir"><strong>Contribuir</strong></a> ·
  <a href="#documentación"><strong>Documentación</strong></a> ·
  <a href="#licencia"><strong>Licencia</strong></a>
</p>

</div>

---

**UDP Map** reúne en una sola aplicación instalable los lugares, salas, avisos temporales, eventos y foro de la **Universidad Diego Portales**. Cualquiera puede explorar el campus sin iniciar sesión; para publicar o participar se usa una cuenta institucional `@mail.udp.cl`.

- **Pensado para el día a día en campus:** busca facultades por calle, número o alias, filtra por planta y encuentra salas con su código real.
- **Datos en vivo y modo demo local:** funciona contra Supabase (Postgres, RLS, RPC y Web Push) o en memoria sin configurar ningún backend.
- **Instalable y accesible:** PWA con soporte ES/EN, tema claro y oscuro, tipografía **DM Sans** y respeto por la preferencia de movimiento reducido.

> Proyecto comunitario independiente hecho por estudiantes · **Universidad Diego Portales**

## Vistas

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/assets/preview-mapa.png" alt="Mapa interactivo UDP Map" /></td>
    <td align="center" width="25%"><img src="docs/assets/preview-eventos.png" alt="Eventos con portada y filtro por facultad" /></td>
    <td align="center" width="25%"><img src="docs/assets/preview-foro.png" alt="Foro por facultad" /></td>
    <td align="center" width="25%"><img src="docs/assets/preview-perfil.png" alt="Perfil con pines e insignias" /></td>
  </tr>
  <tr>
    <td align="center"><sub><strong>Mapa</strong> · pines, sedes y plantas</sub></td>
    <td align="center"><sub><strong>Eventos</strong> · portadas y filtros</sub></td>
    <td align="center"><sub><strong>Foro</strong> · canales y respuestas</sub></td>
    <td align="center"><sub><strong>Perfil</strong> · pines, karma e insignias</sub></td>
  </tr>
</table>

## Qué incluye

| Módulo | Qué puedes hacer |
| --- | --- |
| **Mapa** | Buscar salas, facultades y direcciones; alternar 2D/3D, filtrar por categoría/planta y ver fichas de cada recinto |
| **Pines** | Publicar lugares sugeridos, eventos o reportes con hasta 5 fotos, votos, comentarios en hilo y caducidad automática |
| **Eventos** | Agenda `En vivo` y próximos, filtro por facultad y fecha, salto desde calendario, portadas, programa por bloques y RSVP |
| **Foro** | Tablón general y canales por facultad, hilos fijados/oficiales, votos, respuestas y denuncias |
| **Perfil** | Pines propios, eventos marcados, insignias, clasificación por karma y edición de carrera/facultad |
| **Avisos y Push** | Bandeja agrupada por día, preferencias por tipo y notificaciones Web Push (iOS/Android/escritorio) |
| **Administración** | Resumen operativo, cola de revisión, usuarios/roles/capacidades, difusión y editor de mapeo interior |

## Inicio rápido

Requiere **Node.js 24** (igual que CI).

```bash
git clone https://github.com/ForcexDev/udp-map.git
cd udp-map
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
npm run dev
```

Abre `http://localhost:5173`. **Sin variables de Supabase**, la app arranca en **modo demo** con sesiones de prueba (`Estudiante Demo` y `Admin Demo`), fotos locales y datos en memoria.

> Para conectar tu propio proyecto Supabase, Google OAuth y Web Push, revisa las guías de [desarrollo](docs/guias/desarrollo.md) y [despliegue](docs/guias/despliegue.md). Nunca subas `.env` al repositorio.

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
├── seed/           # Datos semilla
└── functions/      # Edge Functions (p. ej. send-push)
```

Cada dominio cubre `supabase === null` para mantener el modo demo operativo sin backend. La autorización real vive siempre en el servidor (RLS, privilegios SQL y RPC `security definer`).

## Validación

Antes de cerrar un cambio o abrir un PR:

```bash
npm run check:i18n   # Catálogos ES/EN sincronizados
npm run typecheck    # TypeScript estricto
npx vitest run       # Suite de pruebas unitarias e integración
npx eslint src       # Lint del código fuente
npm run build        # Build de producción + PWA
```

Más detalles sobre CI y verificaciones adicionales en [validación](docs/guias/validacion.md).

## Contribuir

Las contribuciones de estudiantes y miembros de la comunidad UDP son bienvenidas — desde corregir una dirección o un icono hasta mejorar rutas o proponer nuevas funciones.

1. Consulta el [plan vivo](docs/ROADMAP.md) para elegir un pendiente.
2. Sigue la guía en [CONTRIBUTING.md](CONTRIBUTING.md) y las reglas de [CLAUDE.md](CLAUDE.md).
3. Abre un Pull Request claro con capturas si tu cambio toca interfaz.

## Documentación

- [Índice documental](docs/README.md) — mapa completo de guías y referencias
- [Plan vivo](docs/ROADMAP.md) — pendientes y decisiones abiertas
- [Referencia del repositorio](docs/referencia/repositorio.md) — responsabilidades y rutas
- [Base de datos](docs/referencia/base-de-datos.md) — esquema, RLS, RPC y discrepancias
- [Salas y direcciones](docs/referencia/salas.md) — convenciones y fuentes externas
- [Registro de cambios](docs/CHANGELOG.md) — novedades por versión

## Licencia

Este repositorio se distribuye actualmente bajo la [licencia MIT](LICENSE) (`Copyright (c) 2026 UDP Map Contributors`).

> **Nota sobre uso académico:** la licencia MIT permite copiar, modificar y redistribuir el código libremente. Si en el futuro el proyecto pasa a un modelo *source-available* (uso exclusivo comunitario/no comercial), se actualizará en el archivo `LICENSE`.
