// ─────────────────────────────────────────────────────────────────────────────
// Por qué esto espera de verdad, y no 1500 ms a ojo.
//
// El aviso y el arreglo eran dos mecanismos que no se hablaban. El aviso sale
// en cuanto `/update-info.json` —una petición de 200 bytes— dice que hay versión
// nueva. Activar la versión nueva, en cambio, exige que el navegador haya
// descargado e instalado el service worker nuevo y que este tome el control.
//
// Si el relevo normal (`registration.update()` → `waiting` → `SKIP_WAITING` →
// `controllerchange`) no logra completarse —por ejemplo, si el worker nuevo
// quedó atascado en un navegador móvil o falló la instalación— recargar a
// ciegas dejaba la app atrapada en el worker viejo sirviendo el `index.html`
// antiguo en bucle. Como respaldo seguro (sin desregistrar el SW para no
// perder la suscripción de Web Push), verificamos red con `/update-info.json`
// y limpiamos solo el caché `workbox-precache-*` para que Workbox haga
// fallback a la red y traiga el `index.html` nuevo en la recarga.
// ─────────────────────────────────────────────────────────────────────────────

/** Plazos acotados para cada fase del relevo del service worker. */
const UPDATE_CHECK_MS = 10_000
const WAIT_FOR_WORKER_MS = 20_000
const CONTROLLER_CHANGE_MS = 8_000
const NETWORK_PROBE_MS = 6_000

/**
 * Espera a que haya un service worker instalado y en espera del relevo.
 * Si ya hay un worker en `waiting` (y ninguno instalándose si `preferInstalling`
 * es falso), lo devuelve al instante.
 */
export function waitForWaitingWorker(
  registration: ServiceWorkerRegistration,
  timeoutMs: number,
): Promise<ServiceWorker | null> {
  if (registration.waiting) return Promise.resolve(registration.waiting)

  return new Promise((resolve) => {
    let settled = false
    const observed = new WeakSet<ServiceWorker>()

    const finish = (worker: ServiceWorker | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      registration.removeEventListener('updatefound', onUpdateFound)
      resolve(worker)
    }

    function onUpdateFound() {
      const installing = registration.installing
      if (!installing || observed.has(installing)) return
      observed.add(installing)

      const checkState = () => {
        // 'installed' con algo en `waiting` es el único momento en que hay a
        // quién pedirle el relevo. 'redundant' significa que se cayó.
        if (installing.state === 'installed' && registration.waiting) finish(registration.waiting)
        if (installing.state === 'redundant') finish(registration.waiting ?? null)
      }

      installing.addEventListener('statechange', checkState)
      checkState()
    }

    const timer = setTimeout(() => finish(registration.waiting ?? null), timeoutMs)
    registration.addEventListener('updatefound', onUpdateFound)
    // Puede que la instalación ya estuviera en marcha antes de suscribirnos.
    onUpdateFound()
  })
}

/**
 * Borra únicamente los cachés de precache de Workbox (`workbox-precache-*`).
 * Conserva teselas, grafo peatonal y el registro del SW (para no destruir la
 * suscripción de notificaciones push). Al faltar `/index.html` en precache,
 * `PrecacheStrategy` hace fallback automático a la red y baja el build nuevo.
 */
export async function clearPrecacheCaches(): Promise<void> {
  if (typeof caches === 'undefined') return
  const keys = await caches.keys()
  await Promise.all(
    keys.filter((key) => key.startsWith('workbox-precache')).map((key) => caches.delete(key)),
  )
}

async function isServerReachable(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), NETWORK_PROBE_MS)
  try {
    const res = await fetch('/update-info.json', {
      cache: 'no-store',
      signal: controller.signal,
    })
    return res.ok
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

function activateWaitingWorker(waiting: ServiceWorker): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false
    const finish = (switched: boolean) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange)
      waiting.removeEventListener?.('statechange', onStateChange)
      resolve(switched)
    }

    const onControllerChange = () => finish(true)
    const onStateChange = () => {
      if (waiting.state === 'activated') finish(true)
      if (waiting.state === 'redundant') finish(false)
    }

    const timer = setTimeout(() => finish(waiting.state === 'activated'), CONTROLLER_CHANGE_MS)
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange, {
      once: true,
    })
    waiting.addEventListener?.('statechange', onStateChange)
    waiting.postMessage({ type: 'SKIP_WAITING' })
  })
}

function waitForInstallingWorker(
  installing: ServiceWorker,
  registration: ServiceWorkerRegistration,
  timeoutMs: number,
): Promise<ServiceWorker | null> {
  if (installing.state === 'installed') return Promise.resolve(registration.waiting ?? installing)
  if (installing.state === 'redundant') return Promise.resolve(registration.waiting ?? null)

  return new Promise((resolve) => {
    let settled = false
    const finish = (worker: ServiceWorker | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      installing.removeEventListener?.('statechange', onStateChange)
      resolve(worker)
    }

    const onStateChange = () => {
      if (installing.state === 'installed') finish(registration.waiting ?? installing)
      if (installing.state === 'redundant') finish(registration.waiting ?? null)
    }

    const timer = setTimeout(() => finish(registration.waiting ?? null), timeoutMs)
    installing.addEventListener('statechange', onStateChange)
  })
}

/**
 * Intenta activar la versión nueva del service worker y recargar la página.
 * Devuelve `true` cuando inicia la recarga y `false` si no hubo conexión ni
 * worker listo (evitando recargar en bucle sobre la versión antigua).
 */
export async function applyUpdate(reload: () => void = () => location.reload()): Promise<boolean> {
  let switched = false

  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    if (registration) {
      // Capturamos cualquier worker que arranque durante `registration.update()`
      // antes de lanzar la petición, evitando perder `updatefound` en carrera.
      let detectedInstalling: ServiceWorker | null = registration.installing ?? null
      const onUpdateFound = () => {
        if (registration.installing) detectedInstalling = registration.installing
      }
      registration.addEventListener('updatefound', onUpdateFound)

      // El navegador solo busca service worker nuevo al cargar la página y cada
      // tantas horas. Si el aviso salió por `visibilitychange` con la pestaña
      // abierta, esa comprobación no ha ocurrido todavía.
      try {
        await Promise.race([
          registration.update(),
          new Promise<void>((resolve) => setTimeout(resolve, UPDATE_CHECK_MS)),
        ])
      } catch (err) {
        console.error('[pwa] No se pudo comprobar si hay versión nueva:', err)
      } finally {
        registration.removeEventListener('updatefound', onUpdateFound)
      }

      const activeInstall = registration.installing ?? detectedInstalling
      let waiting: ServiceWorker | null = null

      if (activeInstall && activeInstall.state === 'installing') {
        waiting = await waitForInstallingWorker(activeInstall, registration, WAIT_FOR_WORKER_MS)
      } else {
        waiting = registration.waiting ?? null
      }

      if (waiting) {
        switched = await activateWaitingWorker(waiting)
      }
    }
  } catch (err) {
    console.error('[pwa] No se pudo aplicar la actualización:', err)
  }

  if (switched) {
    reload()
    return true
  }

  // Respaldo ante SW atascado, instalación `redundant` o ausencia de registro:
  // solo limpiamos el precache y recargamos si comprobamos que hay red real.
  if (await isServerReachable()) {
    try {
      await clearPrecacheCaches()
    } catch (err) {
      console.error('[pwa] No se pudo limpiar el caché de precache:', err)
    }
    reload()
    return true
  }

  return false
}
