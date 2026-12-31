# Actualización y caché de la PWA

Contrato del mecanismo versionado y sus límites. Las pruebas están en
[validación](../guias/validacion.md#comprobar-una-actualizacion-pwa);
la configuración de hosting, en [despliegue](../guias/despliegue.md).

## Detección por identidad de build

Vite define `__BUILD_ID__` y emite `/update-info.json` con el mismo `buildId`:
`VERCEL_GIT_COMMIT_SHA` o `dev` si falta. `UpdatePrompt` compara el ID del bundle
con el del servidor; `shouldShowUpdate` centraliza la decisión. El JSON también
lleva `version` (SemVer más commit) y los puntos de la sección del CHANGELOG de
esa versión; ninguno de los dos decide si se avisa
([publicar una versión](../guias/despliegue.md#publicar-una-version)).

Comprueba al montar con página visible y al volver a hacerla visible. El fetch
usa `cache: 'no-store'` y los patrones de precache no incluyen JSON. Si cambia
alguna condición, revisa que el detector no lea el stamp del worker antiguo.

La identidad es la SHA suministrada, no cada ejecución de despliegue. Reconstruir
la misma SHA puede no cambiarla. Sin variable todos los builds usan `dev` y
el aviso queda desactivado de hecho.

«Más tarde» guarda el ID en `localStorage['udp-update-dismissed-build']`:
sobrevive recargas y reaperturas; otro ID puede volver a avisar. Sin red no
se detecta una versión nueva.

## Aplicación del relevo

`shared/utils/swUpdate.ts::applyUpdate`:

1. Suscribe `updatefound` antes de lanzar `registration.update()` (acotado a
   `UPDATE_CHECK_MS`, 10 segundos) para no perder instalaciones o fallos rápidos
   en carrera.
2. Si hay un worker instalándose, espera a que pase a `installed` hasta
   `WAIT_FOR_WORKER_MS` (20 segundos); si ya existe uno en `waiting`, lo toma de
   inmediato.
3. Envía `SKIP_WAITING` y espera `controllerchange` o la activación del worker
   hasta `CONTROLLER_CHANGE_MS` (8 segundos). Con `workbox.clientsClaim: true`,
   el relevo toma control de las ventanas abiertas tras activar.
4. Si el relevo normal tuvo éxito, recarga la página. Si no hubo worker listo
   (por ejemplo, worker atascado o instalación `redundant`), comprueba red real
   contra `/update-info.json`: con red, borra únicamente los cachés
   `workbox-precache-*` (sin desregistrar el SW para no perder suscripciones
   Web Push ni borrar teselas/grafo) y recarga para que Workbox haga fallback a
   la red y baje el `index.html` nuevo; sin red, no recarga en bucle y
   `UpdatePrompt` muestra un mensaje de error para reintentar.

`0d3ed85` registra por qué se añadió espera real: recargar demasiado pronto
podía reiniciar una instalación aún en curso. La cifra de precache que acompañó
aquel diagnóstico es histórica; luego se excluyó `fic.png` y los chunks de
`/assets/` pasaron a caché bajo demanda para evitar descargas secuenciales
largas.

## Registro y caché

`VitePWA` usa `registerType: 'prompt'` con `clientsClaim: true` y genera `sw.js`;
inyecta el registro en el HTML (`registerSW.js`). No se importa
`virtual:pwa-register`. No edites el worker generado: `public/push-sw.js` sí es
fuente mantenida y se incorpora con `workbox.importScripts`. Su contrato está en
[notificaciones](notificaciones.md#worker-y-toque). En `vercel.json`,
`/update-info.json` usa `no-cache, no-store, must-revalidate` y los scripts del
worker (`sw.js`, `registerSW.js`, `push-sw.js`) usan
`no-cache, max-age=0, must-revalidate`.

El precache se mantiene mínimo (`index.html`, `manifest.webmanifest`, iconos
estáticos SVG/PNG y fuentes `.woff2`) porque Workbox instala las entradas del
precache estrictamente una por una. Todos los bundles JS, CSS y el worker
externo de MapLibre (`maplibre-gl-worker-*.mjs`) emitidos con hash inmutable en
`/assets/` se descargan en paralelo y quedan en caché local mediante
`runtimeCaching` (`CacheFirst` en `app-assets`, máximo 150 entradas y 30 días),
así que cada despliegue solo cambia `index.html` en el precache del SW.
Las fotos de `public/places/` y `public/portada-*.jpg` quedan fuera del precache
porque `globPatterns` excluye `.jpg`; se sirven bajo demanda con caché HTTP del
navegador.

Teselas y glyphs OpenFreeMap usan `CacheFirst` en `openfreemap-tiles`, con
máximo de entradas configurado y retención de 30 días. Reutiliza lo descargado;
no descarga todo el campus. Datos Supabase, rutas y fuentes externas no se
convierten en una base offline por instalar la PWA.

## Versión visible y notas

La versión es SemVer de `package.json` más el commit del build como metadato
(`1.0.0-alpha.1+a1b2c3d`, `.dirty` con cambios sin commitear). El commit sale de
`VERCEL_GIT_COMMIT_SHA` o de `git rev-parse`, así que no depende del historial
que clone el hosting; el antiguo `MAJOR.MINOR+COMMITS` salía siempre `+10` en
Vercel. Sin Git queda la versión sola. Funciones puras en
`shared/utils/appVersion.ts`; flujo en
[publicar una versión](../guias/despliegue.md#publicar-una-version).

`updateInfoJson` lee solo la sección `## <versión>` de
[`docs/CHANGELOG.md`](../CHANGELOG.md). El build falla si esa sección no existe o
está vacía, y `appVersion.test.ts` lo comprueba antes en CI. Las secciones
antiguas quedan como histórico y no vuelven al aviso.
