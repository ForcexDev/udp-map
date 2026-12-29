import { create } from 'zustand'
import type { NavEndpoint, NavMode, NavProfile } from '@/shared/utils/routing/types'

// ─────────────────────────────────────────────────────────────────────────────
// Estado global de navegación Pin-a-Pin.
//
// Vive en `shared/stores/` y no importa `uiStore` ni ningún dominio de
// `features/` para evitar dependencias circulares entre `map`, `pins`,
// `wayfinding` y `app/Layout`.
// ─────────────────────────────────────────────────────────────────────────────

export interface NavigationState {
  mode: NavMode
  /** Por defecto `{ kind: 'gps' }` cuando se abre hacia un destino. */
  origin: NavEndpoint | null
  destination: NavEndpoint | null
  profile: NavProfile
  pickingField: 'origin' | 'destination' | null
  pickingSubMode: 'search' | 'map'
  activeStepIndex: number
  selectedPreviewStepIndex: number | null
  followCamera: boolean
  voiceEnabled: boolean
  /** Si se abrió desde `PinDetail`, permite restaurar ese pin al volver atrás. */
  returnToPinId: string | null

  openDirectionsTo: (
    dest: NavEndpoint,
    opts?: { returnToPinId?: string | null; origin?: NavEndpoint | null },
  ) => void
  openDirectionsFrom: (origin: NavEndpoint) => void
  openEmptyDirections: () => void
  openEndpointPicker: (field: 'origin' | 'destination', subMode?: 'search' | 'map') => void
  closeEndpointPicker: () => void
  setEndpoint: (field: 'origin' | 'destination', ep: NavEndpoint) => void
  swapEndpoints: () => void
  setProfile: (profile: NavProfile) => void
  setActiveStepIndex: (index: number) => void
  setSelectedPreviewStepIndex: (index: number | null) => void
  setFollowCamera: (follow: boolean) => void
  setVoiceEnabled: (enabled: boolean) => void
  startNavigation: () => void
  backToPlanning: () => void
  /** Sale a `idle` y devuelve `returnToPinId` si `restorePin` es true. */
  exitNavigation: (restorePin?: boolean) => string | null
}

const DEFAULT_ORIGIN: NavEndpoint = { kind: 'gps' }

export const useNavigationStore = create<NavigationState>((set, get) => ({
  mode: 'idle',
  origin: null,
  destination: null,
  profile: 'fastest',
  pickingField: null,
  pickingSubMode: 'search',
  activeStepIndex: 0,
  selectedPreviewStepIndex: null,
  followCamera: true,
  voiceEnabled: false,
  returnToPinId: null,

  openDirectionsTo: (dest, opts) =>
    set((s) => ({
      mode: 'planning',
      origin: opts?.origin !== undefined ? opts.origin : (s.origin ?? DEFAULT_ORIGIN),
      destination: dest,
      pickingField: null,
      pickingSubMode: 'search',
      activeStepIndex: 0,
      selectedPreviewStepIndex: null,
      followCamera: true,
      returnToPinId: opts?.returnToPinId ?? null,
    })),

  openDirectionsFrom: (origin) =>
    set({
      mode: 'picking-endpoint',
      origin,
      destination: null,
      pickingField: 'destination',
      pickingSubMode: 'search',
      activeStepIndex: 0,
      selectedPreviewStepIndex: null,
      followCamera: true,
      returnToPinId: null,
    }),

  openEmptyDirections: () =>
    set({
      mode: 'picking-endpoint',
      origin: DEFAULT_ORIGIN,
      destination: null,
      pickingField: 'destination',
      pickingSubMode: 'search',
      activeStepIndex: 0,
      selectedPreviewStepIndex: null,
      followCamera: true,
      returnToPinId: null,
    }),

  openEndpointPicker: (field, subMode = 'search') =>
    set({
      mode: 'picking-endpoint',
      pickingField: field,
      pickingSubMode: subMode,
    }),

  closeEndpointPicker: () =>
    set((s) => ({
      mode: s.origin && s.destination ? 'planning' : 'idle',
      pickingField: null,
      pickingSubMode: 'search',
    })),

  setEndpoint: (field, ep) =>
    set((s) => {
      const nextOrigin = field === 'origin' ? ep : s.origin
      const nextDestination = field === 'destination' ? ep : s.destination
      const bothReady = nextOrigin !== null && nextDestination !== null
      return {
        origin: nextOrigin,
        destination: nextDestination,
        mode: bothReady ? 'planning' : 'picking-endpoint',
        pickingField: bothReady ? null : field === 'origin' ? 'destination' : 'origin',
        pickingSubMode: 'search',
        activeStepIndex: 0,
        selectedPreviewStepIndex: null,
      }
    }),

  swapEndpoints: () =>
    set((s) => {
      if (!s.origin || !s.destination) return s
      return {
        origin: s.destination,
        destination: s.origin,
        activeStepIndex: 0,
        selectedPreviewStepIndex: null,
      }
    }),

  setProfile: (profile) =>
    set({
      profile,
      activeStepIndex: 0,
      selectedPreviewStepIndex: null,
    }),

  setActiveStepIndex: (index) => set({ activeStepIndex: Math.max(0, index) }),

  setSelectedPreviewStepIndex: (index) => set({ selectedPreviewStepIndex: index }),

  setFollowCamera: (follow) => set({ followCamera: follow }),

  setVoiceEnabled: (enabled) => set({ voiceEnabled: enabled }),

  startNavigation: () =>
    set((s) => {
      if (!s.origin || !s.destination) return s
      return {
        mode: 'active',
        pickingField: null,
        activeStepIndex: 0,
        selectedPreviewStepIndex: null,
        followCamera: true,
      }
    }),

  backToPlanning: () =>
    set((s) => ({
      mode: s.origin && s.destination ? 'planning' : 'idle',
      pickingField: null,
      selectedPreviewStepIndex: null,
      followCamera: true,
    })),

  exitNavigation: (restorePin = false) => {
    const returnId = restorePin ? get().returnToPinId : null
    set({
      mode: 'idle',
      origin: null,
      destination: null,
      pickingField: null,
      pickingSubMode: 'search',
      activeStepIndex: 0,
      selectedPreviewStepIndex: null,
      followCamera: true,
      voiceEnabled: false,
      returnToPinId: null,
    })
    return returnId
  },
}))
