import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUIStore } from '@/shared/stores/uiStore'
import { useUserLocation } from './useUserLocation'

type SuccessCb = (pos: GeolocationPosition) => void
type ErrorCb = (err: GeolocationPositionError) => void

function makePos(lat: number, lng: number): GeolocationPosition {
  return {
    coords: {
      latitude: lat,
      longitude: lng,
      accuracy: 10,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      toJSON: () => ({}),
    },
    timestamp: Date.now(),
    toJSON: () => ({}),
  }
}

function makeGeoErr(code: 1 | 2 | 3): GeolocationPositionError {
  return {
    code,
    message: 'geo error',
    PERMISSION_DENIED: 1,
    POSITION_UNAVAILABLE: 2,
    TIMEOUT: 3,
  }
}

describe('useUserLocation — condiciones de carrera, reintentos y brújula', () => {
  let watchCalls: { id: number; ok: SuccessCb; fail: ErrorCb }[] = []
  let clearWatchMock: ReturnType<typeof vi.fn>
  let watchPositionMock: ReturnType<typeof vi.fn>
  let nextWatchId = 1

  beforeEach(() => {
    vi.useFakeTimers()
    watchCalls = []
    nextWatchId = 1
    clearWatchMock = vi.fn()
    watchPositionMock = vi.fn((ok: SuccessCb, fail: ErrorCb) => {
      const id = nextWatchId++
      watchCalls.push({ id, ok, fail })
      return id
    })
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        watchPosition: watchPositionMock,
        clearWatch: clearWatchMock,
      },
    })
    useUIStore.getState().clearToast()
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('limpia watchPosition tras un error inicial y permite reintentar limpiamente', async () => {
    const { result } = renderHook(() => useUserLocation())

    const p1 = result.current.requestLocation()
    expect(watchPositionMock).toHaveBeenCalledTimes(1)

    act(() => {
      watchCalls[0].fail(makeGeoErr(3)) // TIMEOUT
    })
    await expect(p1).rejects.toThrow('LOCATION_ERROR')
    expect(clearWatchMock).toHaveBeenCalledWith(1)

    // El segundo intento debe abrir un watchPosition nuevo y resolver con el fix
    const p2 = result.current.requestLocation()
    expect(watchPositionMock).toHaveBeenCalledTimes(2)

    act(() => {
      watchCalls[1].ok(makePos(-33.4527, -70.661))
    })
    await expect(p2).resolves.toEqual({ lat: -33.4527, lng: -70.661 })
    expect(result.current.isTracking).toBe(true)
    expect(result.current.loc).toEqual({ lat: -33.4527, lng: -70.661 })
  })

  it('dos llamadas concurrentes comparten el mismo watch y ambas resuelven o rechazan juntas', async () => {
    const { result } = renderHook(() => useUserLocation())

    const a = result.current.requestLocation()
    const b = result.current.requestLocation()
    expect(watchPositionMock).toHaveBeenCalledTimes(1)

    act(() => {
      watchCalls[0].fail(makeGeoErr(1)) // PERMISSION_DENIED
    })
    await expect(a).rejects.toThrow('PERMISSION_DENIED')
    await expect(b).rejects.toThrow('PERMISSION_DENIED')
    expect(clearWatchMock).toHaveBeenCalledWith(1)

    // Ahora ambos concurrentes tienen éxito juntos
    const c = result.current.requestLocation()
    const d = result.current.requestLocation()
    expect(watchPositionMock).toHaveBeenCalledTimes(2)

    act(() => {
      watchCalls[1].ok(makePos(-33.451, -70.662))
    })
    await expect(c).resolves.toEqual({ lat: -33.451, lng: -70.662 })
    await expect(d).resolves.toEqual({ lat: -33.451, lng: -70.662 })
  })

  it('un TIMEOUT pasajero bajo techo conserva la última ubicación válida', async () => {
    const { result } = renderHook(() => useUserLocation())

    const p1 = result.current.requestLocation()
    act(() => {
      watchCalls[0].ok(makePos(-33.4528, -70.6608))
    })
    await expect(p1).resolves.toEqual({ lat: -33.4528, lng: -70.6608 })

    // Timeout transitorio al entrar a un edificio: no debe borrar el punto ni cancelar el watch
    act(() => {
      watchCalls[0].fail(makeGeoErr(3))
    })
    expect(clearWatchMock).not.toHaveBeenCalled()
    expect(result.current.loc).toEqual({ lat: -33.4528, lng: -70.6608 })
    expect(result.current.isTracking).toBe(true)
  })

  it('no dispara toast falso de brújula bloqueada en escritorio y cancela el timer al desmontar', async () => {
    const { result } = renderHook(() => useUserLocation())

    const p1 = result.current.requestLocation()
    act(() => {
      watchCalls[0].ok(makePos(-33.4528, -70.6608))
      vi.advanceTimersByTime(2000)
    })
    await p1
    expect(useUIStore.getState().toast).toBeNull()

    // En móvil (`pointer: coarse`), desmontar antes de 1,5 s cancela el timer sin disparar toast
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: true }),
    })
    const mobileHook = renderHook(() => useUserLocation())
    void mobileHook.result.current.requestLocation().catch(() => {})
    mobileHook.unmount()
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(useUIStore.getState().toast).toBeNull()
  })
})
