import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyUpdate, clearPrecacheCaches, waitForWaitingWorker } from './swUpdate'

// ─────────────────────────────────────────────────────────────────────────────
// El bucle de "le doy a actualizar como 40 veces".
//
// El aviso sale en cuanto `/update-info.json` dice que hay versión nueva —una
// petición de 200 bytes—, pero activarla exige que el navegador se haya bajado
// e instalado el service worker. Si al pulsar no había nada en `waiting` o el
// relevo se atascaba, recargar a ciegas devolvía el HTML viejo y reaparecía el
// mismo aviso en bucle.
//
// Estas pruebas verifican tanto la espera del worker nuevo como el respaldo que
// limpia solo `workbox-precache-*` (sin desregistrar el SW ni perder Web Push)
// cuando hay red, y que evita el bucle cuando el dispositivo está sin conexión.
// ─────────────────────────────────────────────────────────────────────────────

type Listener = () => void

/** Un doble del registro con el ciclo de vida que nos importa. */
function fakeRegistration() {
  const listeners: Record<string, Listener[]> = {}
  const workerListeners: Listener[] = []

  const installing = {
    state: 'installing' as ServiceWorker['state'],
    addEventListener: (_: string, fn: Listener) => {
      workerListeners.push(fn)
    },
    removeEventListener: (_: string, fn: Listener) => {
      const idx = workerListeners.indexOf(fn)
      if (idx !== -1) workerListeners.splice(idx, 1)
    },
  }

  const registration = {
    waiting: null as unknown,
    installing: null as unknown,
    update: vi.fn(async () => undefined),
    unregister: vi.fn(async () => true),
    addEventListener: (evento: string, fn: Listener) => {
      ;(listeners[evento] ??= []).push(fn)
    },
    removeEventListener: (evento: string, fn: Listener) => {
      listeners[evento] = (listeners[evento] ?? []).filter((l) => l !== fn)
    },
  }

  return {
    registration: registration as unknown as ServiceWorkerRegistration,
    mock: registration,
    /** Simula que el navegador empieza a instalar la versión nueva. */
    empiezaInstalacion() {
      registration.installing = installing
      for (const fn of listeners.updatefound ?? []) fn()
    },
    /** Simula que termina de instalarse y queda esperando el relevo. */
    terminaInstalacion(worker: unknown = { state: 'installed', postMessage: vi.fn() }) {
      installing.state = 'installed'
      registration.installing = null
      registration.waiting = worker
      for (const fn of workerListeners.slice()) fn()
      return worker
    },
    /** Simula que la instalación se cae. */
    fallaInstalacion() {
      installing.state = 'redundant'
      registration.installing = null
      for (const fn of workerListeners.slice()) fn()
    },
    suscriptores: () => (listeners.updatefound ?? []).length,
  }
}

describe('waitForWaitingWorker', () => {
  it('devuelve al instante el worker que ya estaba esperando', async () => {
    const waiting = { postMessage: vi.fn() }
    const registration = { waiting } as unknown as ServiceWorkerRegistration
    expect(await waitForWaitingWorker(registration, 1000)).toBe(waiting)
  })

  it('espera a que termine de instalarse cuando al pulsar no hay nada', async () => {
    // ESTE es el caso del bucle: se pulsa "Actualizar" y el worker nuevo aún se
    // está descargando. Antes se mandaba SKIP_WAITING al vacío y se recargaba.
    const doble = fakeRegistration()
    const promesa = waitForWaitingWorker(doble.registration, 5000)

    doble.empiezaInstalacion()
    const worker = doble.terminaInstalacion()

    expect(await promesa).toBe(worker)
  })

  it('se rinde si la instalación se cae, en vez de esperar el plazo entero', async () => {
    const doble = fakeRegistration()
    const promesa = waitForWaitingWorker(doble.registration, 60_000)

    doble.empiezaInstalacion()
    doble.fallaInstalacion()

    expect(await promesa).toBeNull()
  })

  it('devuelve null al agotarse el plazo si nunca hubo worker', async () => {
    vi.useFakeTimers()
    try {
      const doble = fakeRegistration()
      const promesa = waitForWaitingWorker(doble.registration, 30_000)
      await vi.advanceTimersByTimeAsync(31_000)
      // Null y no colgado: `applyUpdate` pasa al respaldo y no deja el botón preso.
      expect(await promesa).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('se da de baja del registro al terminar, sin dejar suscripciones sueltas', async () => {
    const doble = fakeRegistration()
    const promesa = waitForWaitingWorker(doble.registration, 5000)
    expect(doble.suscriptores()).toBe(1)

    doble.empiezaInstalacion()
    doble.terminaInstalacion()
    await promesa

    expect(doble.suscriptores()).toBe(0)
  })
})

describe('clearPrecacheCaches y applyUpdate', () => {
  const originalSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker')
  const originalCaches = Object.getOwnPropertyDescriptor(globalThis, 'caches')
  const originalFetch = globalThis.fetch

  afterEach(() => {
    if (originalSW) Object.defineProperty(navigator, 'serviceWorker', originalSW)
    else delete (navigator as unknown as Record<string, unknown>).serviceWorker
    if (originalCaches) Object.defineProperty(globalThis, 'caches', originalCaches)
    else delete (globalThis as unknown as Record<string, unknown>).caches
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
  })

  function mockCaches(names: string[]) {
    const deleted: string[] = []
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: {
        keys: vi.fn(async () => names),
        delete: vi.fn(async (name: string) => {
          deleted.push(name)
          return true
        }),
      },
    })
    return deleted
  }

  function mockServiceWorker(registration: ServiceWorkerRegistration | undefined) {
    const swListeners: Record<string, Listener[]> = {}
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: vi.fn(async () => registration),
        addEventListener: (ev: string, fn: Listener) => {
          ;(swListeners[ev] ??= []).push(fn)
        },
        removeEventListener: (ev: string, fn: Listener) => {
          swListeners[ev] = (swListeners[ev] ?? []).filter((l) => l !== fn)
        },
      },
    })
    return {
      emitControllerChange() {
        for (const fn of (swListeners.controllerchange ?? []).slice()) fn()
      },
    }
  }

  it('clearPrecacheCaches borra solo workbox-precache-* y conserva teselas y grafo', async () => {
    const deleted = mockCaches([
      'workbox-precache-v2-https://udp-map.vercel.app/',
      'app-assets',
      'openfreemap-tiles',
      'campus-walk-graph',
    ])

    await clearPrecacheCaches()

    expect(deleted).toEqual(['workbox-precache-v2-https://udp-map.vercel.app/'])
  })

  it('activa el worker que llega durante registration.update() y recarga sin borrar cachés', async () => {
    const doble = fakeRegistration()
    const sw = mockServiceWorker(doble.registration)
    const deleted = mockCaches(['workbox-precache-v2-https://udp-map.vercel.app/'])
    const reload = vi.fn()

    const waitingWorker = {
      state: 'installed' as ServiceWorker['state'],
      postMessage: vi.fn((msg: { type?: string }) => {
        if (msg.type === 'SKIP_WAITING') {
          waitingWorker.state = 'activated'
          sw.emitControllerChange()
        }
      }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }

    doble.mock.update.mockImplementation(async () => {
      doble.empiezaInstalacion()
      setTimeout(() => doble.terminaInstalacion(waitingWorker), 5)
    })

    const result = await applyUpdate(reload)

    expect(result).toBe(true)
    expect(waitingWorker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    expect(reload).toHaveBeenCalledTimes(1)
    expect(deleted).toEqual([])
    expect(doble.mock.unregister).not.toHaveBeenCalled()
  })

  it('cuando el SW no entrega waiting pero hay red, limpia solo precache y recarga sin desregistrar Push', async () => {
    const doble = fakeRegistration()
    mockServiceWorker(doble.registration)
    const deleted = mockCaches([
      'workbox-precache-v2-https://udp-map.vercel.app/',
      'openfreemap-tiles',
    ])
    globalThis.fetch = vi.fn(async () => new Response('{}', { status: 200 })) as typeof fetch
    const reload = vi.fn()

    const result = await applyUpdate(reload)

    expect(result).toBe(true)
    expect(deleted).toEqual(['workbox-precache-v2-https://udp-map.vercel.app/'])
    expect(doble.mock.unregister).not.toHaveBeenCalled()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('cuando no hay waiting ni red, no borra el caché offline ni recarga en bucle', async () => {
    const doble = fakeRegistration()
    mockServiceWorker(doble.registration)
    const deleted = mockCaches(['workbox-precache-v2-https://udp-map.vercel.app/'])
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch
    const reload = vi.fn()

    const result = await applyUpdate(reload)

    expect(result).toBe(false)
    expect(deleted).toEqual([])
    expect(reload).not.toHaveBeenCalled()
  })
})
