import { useCallback, useEffect, useRef, useState } from 'react'
import i18n from '@/shared/lib/i18n'
import { useUIStore } from '@/shared/stores/uiStore'
import type { LatLng } from '@/shared/utils/geo'

// ─────────────────────────────────────────────────────────────────────────────
// Seguimiento de ubicación GPS y brújula (`useUserLocation`).
//
// Reglas clave para evitar condiciones de carrera:
// - Cola de `waiters`: múltiples llamadas concurrentes a `requestLocation()`
//   comparten el mismo `watchPosition` y todas resuelven o rechazan juntas.
// - Reintento limpio: ante `PERMISSION_DENIED` o fallo antes del primer fix,
//   se ejecuta `clearWatch` y se limpia `watchIdRef` para que el siguiente
//   intento abra un watch nuevo en lugar de colgarse.
// - Tolerancia bajo techo: un `TIMEOUT` o `POSITION_UNAVAILABLE` pasajero
//   cuando ya existe una lectura válida conserva la última ubicación sin borrar
//   el punto rojo ni expulsar al usuario de «Cómo llegar».
// - Brújula segura: guardia síncrona antes de `await requestPermission()` (iOS)
//   y aviso de sensor bloqueado solo en dispositivos táctiles (`pointer: coarse`),
//   cancelando su temporizador al desmontar.
// ─────────────────────────────────────────────────────────────────────────────

interface Waiter {
  resolve: (v: LatLng | null) => void
  reject: (err: Error) => void
}

const COMPASS_HEALTH_MS = 1500
const COMPASS_THROTTLE_MS = 100
const GPS_TIMEOUT_MS = 8000

export function useUserLocation() {
  const [loc, setLoc] = useState<LatLng | null>(null)
  const [heading, setHeading] = useState<number | null>(null)
  const [isTracking, setIsTracking] = useState(false)

  const watchIdRef = useRef<number | null>(null)
  const locRef = useRef<LatLng | null>(null)
  const waitersRef = useRef<Waiter[]>([])
  const mountedRef = useRef(true)

  const compassHandlerRef = useRef<((e: DeviceOrientationEvent) => void) | null>(null)
  const compassStartingRef = useRef(false)
  const compassTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const flushResolve = (value: LatLng | null) => {
    const waiters = waitersRef.current
    waitersRef.current = []
    for (const w of waiters) w.resolve(value)
  }

  const flushReject = (err: Error) => {
    const waiters = waitersRef.current
    waitersRef.current = []
    for (const w of waiters) w.reject(err)
  }

  const stopWatch = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation?.clearWatch(watchIdRef.current)
      watchIdRef.current = null
    }
  }, [])

  const startCompass = useCallback(async () => {
    if (compassHandlerRef.current || compassStartingRef.current) return
    compassStartingRef.current = true

    // 1. Manejo de permisos obligatorio para iOS 13+
    interface DeviceOrientationiOS {
      requestPermission?: () => Promise<'granted' | 'denied'>
    }
    const DeviceOrientationAny = window.DeviceOrientationEvent as unknown as DeviceOrientationiOS
    if (
      typeof DeviceOrientationAny !== 'undefined' &&
      typeof DeviceOrientationAny.requestPermission === 'function'
    ) {
      try {
        const permission = await DeviceOrientationAny.requestPermission()
        if (permission !== 'granted' || !mountedRef.current) {
          compassStartingRef.current = false
          return
        }
      } catch {
        // En iOS, llamar fuera de un gesto directo lanza NotAllowedError;
        // liberamos el flag para que un toque posterior al botón de ubicación sí pueda pedirlo.
        compassStartingRef.current = false
        return
      }
    }

    if (!mountedRef.current || compassHandlerRef.current) {
      compassStartingRef.current = false
      return
    }

    let lastUpdate = 0
    let hasAbsoluteData = false
    let hasReceivedData = false

    interface ExtendedDeviceOrientationEvent extends DeviceOrientationEvent {
      webkitCompassHeading?: number
    }

    const handler = (e: DeviceOrientationEvent) => {
      const extEv = e as ExtendedDeviceOrientationEvent
      const isAbsolute =
        e.type === 'deviceorientationabsolute' ||
        e.absolute === true ||
        extEv.webkitCompassHeading !== undefined

      if (isAbsolute) {
        hasAbsoluteData = true
      } else if (hasAbsoluteData) {
        return
      }

      hasReceivedData = true
      if (compassTimerRef.current !== null) {
        clearTimeout(compassTimerRef.current)
        compassTimerRef.current = null
      }

      const now = Date.now()
      if (now - lastUpdate < COMPASS_THROTTLE_MS) return
      lastUpdate = now

      const h = extEv.webkitCompassHeading ?? (e.alpha !== null ? (360 - e.alpha) % 360 : null)
      if (mountedRef.current) setHeading(h)
    }

    compassHandlerRef.current = handler
    compassStartingRef.current = false

    const hasAbsolute = 'ondeviceorientationabsolute' in window
    const primaryEvent = hasAbsolute ? 'deviceorientationabsolute' : 'deviceorientation'

    window.addEventListener(primaryEvent, handler as EventListener, true)
    if (hasAbsolute) {
      window.addEventListener('deviceorientation', handler, true)
    }

    // Health check para bloqueo de sensores (p. ej. Escudos Brave): solo en dispositivos táctiles,
    // nunca en PC de escritorio sin magnetómetro.
    const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false
    if (isCoarsePointer) {
      compassTimerRef.current = setTimeout(() => {
        compassTimerRef.current = null
        if (!hasReceivedData && mountedRef.current) {
          useUIStore
            .getState()
            .showToast(
              i18n.t(
                'map.compassBlocked',
                'Brújula bloqueada. Permite acceso a “Sensores de movimiento” en tu navegador (ej. Escudos Brave).',
              ),
            )
        }
      }, COMPASS_HEALTH_MS)
    }
  }, [])

  const requestLocation = useCallback((): Promise<LatLng | null> => {
    void startCompass()

    // Ya estamos rastreando con lectura válida: resolver al instante sin abrir otro watch.
    if (watchIdRef.current !== null && locRef.current) {
      return Promise.resolve(locRef.current)
    }

    // Ya existe un watch esperando el primer fix: encolar este caller en los mismos waiters.
    if (watchIdRef.current !== null) {
      return new Promise<LatLng | null>((resolve, reject) => {
        waitersRef.current.push({ resolve, reject })
      })
    }

    if (!navigator.geolocation) {
      return Promise.reject(new Error('NO_GEOLOCATION'))
    }

    return new Promise<LatLng | null>((resolve, reject) => {
      waitersRef.current.push({ resolve, reject })

      const watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (!mountedRef.current) return
          const newLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude }
          locRef.current = newLoc
          setLoc(newLoc)
          setIsTracking(true)
          flushResolve(newLoc)
        },
        (err) => {
          if (!mountedRef.current) return
          const denied = err.code === 1 || err.code === err.PERMISSION_DENIED

          if (denied) {
            stopWatch()
            locRef.current = null
            setLoc(null)
            setIsTracking(false)
            flushReject(new Error('PERMISSION_DENIED'))
            return
          }

          // Si ya teníamos una posición válida (p. ej. entrando bajo techo en un edificio),
          // conservamos el último punto y dejamos que `watchPosition` siga intentando.
          if (locRef.current !== null) {
            flushResolve(locRef.current)
            return
          }

          // Error antes del primer fix (TIMEOUT o POSITION_UNAVAILABLE): limpiar el watch
          // para permitir un reintento limpio cuando el usuario vuelva a tocar.
          stopWatch()
          setIsTracking(false)
          flushReject(new Error('LOCATION_ERROR'))
        },
        { enableHighAccuracy: true, timeout: GPS_TIMEOUT_MS },
      )

      watchIdRef.current = watchId
    })
  }, [startCompass, stopWatch])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      stopWatch()
      waitersRef.current = []
      if (compassTimerRef.current !== null) {
        clearTimeout(compassTimerRef.current)
        compassTimerRef.current = null
      }
      if (compassHandlerRef.current) {
        const handler = compassHandlerRef.current
        compassHandlerRef.current = null
        const hasAbsolute = 'ondeviceorientationabsolute' in window
        const primaryEvent = hasAbsolute ? 'deviceorientationabsolute' : 'deviceorientation'
        window.removeEventListener(primaryEvent, handler as EventListener, true)
        if (hasAbsolute) {
          window.removeEventListener('deviceorientation', handler, true)
        }
      }
      compassStartingRef.current = false
    }
  }, [stopWatch])

  return { loc, heading, isTracking, requestLocation }
}
