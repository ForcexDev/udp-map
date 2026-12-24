# Cómo contribuir a UDP Map

¡Gracias por ayudar a mejorar el mapa de la Universidad Diego Portales! Cualquier
estudiante o integrante de la comunidad puede aportar código, datos verificados
del campus, traducciones o reportes de errores.

## Antes de empezar

1. Revisa el [plan vivo](docs/ROADMAP.md) para ver qué está pendiente y evitar
   duplicar trabajo.
2. Lee las reglas base en [CLAUDE.md](CLAUDE.md) (y la referencia de código en
   [docs/referencia/repositorio.md](docs/referencia/repositorio.md)).
3. No subas `.env`, claves privadas ni datos personales al repositorio.

## Flujo de trabajo

```bash
git clone https://github.com/ForcexDev/udp-map.git
cd udp-map
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
npm run dev
```

Sin credenciales de Supabase, la app corre en **modo demo** con sesiones y datos
en memoria, ideal para desarrollar y probar cambios de interfaz sin tocar la base
real.

### Checklist antes de abrir un PR

```bash
npm run check:i18n
npm run typecheck
npx vitest run
npx eslint src
```

- Mantén los textos de interfaz en i18n (`t('clave', 'respaldo')`) con ES y EN
  sincronizados.
- Si cambias el esquema o una RPC, incluye migración nueva, actualización de
  `supabase/schema/baseline.sql` y `docs/referencia/base-de-datos.md`. Nunca
  edites una migración ya aplicada.
- Si tu cambio afecta rutas, comportamiento visible o decisiones técnicas,
  actualiza la documentación correspondiente (`docs/CHANGELOG.md`,
  `docs/referencia/repositorio.md` o `docs/ROADMAP.md`).
- Para cambios de interfaz, adjunta capturas en móvil y escritorio (claro y
  oscuro) en la descripción del PR.

## ¿Reportar un error o proponer una idea?

Abre un Issue describiendo qué pasó, en qué dispositivo/navegador lo viste y, si
es posible, una captura.
