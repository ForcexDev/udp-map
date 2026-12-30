import { create } from 'zustand'

export type Theme = 'light' | 'dark' | 'system'
export type OsmContextMode = 'auto' | 'show' | 'hide'

interface DraftLocation {
  lat: number
  lng: number
}

type DraftPinType = 'report' | 'place' | 'event' | null

/**
 * Qué lugar mapeado se tocó para abrir la ficha de la facultad.
 *
 * NO abre un panel propio. Antes cada edificio y cada área tenían su tarjeta
 * ("Edificio Ejército 441 · Nada publicado aquí todavía"), que competía con el
 * feed de la facultad y repartía los posts en fichas casi siempre vacías. Ahora
 * hay una sola ficha, la de la facultad, y esto solo dice por dónde se entró
 * para preseleccionar ese lugar en su filtro.
 */
export interface PlaceFocus {
  kind: 'area' | 'building'
  id: string
}

interface UIState {
  theme: Theme
  setTheme: (theme: Theme) => void

  campusId: string
  setCampusId: (id: string) => void

  loginModalOpen: boolean
  openLoginModal: () => void
  closeLoginModal: () => void

  profileSetupPreview: boolean
  openProfileSetupPreview: () => void
  closeProfileSetupPreview: () => void

  tutorialOpen: boolean
  openTutorial: () => void
  closeTutorial: () => void

  aboutOpen: boolean
  openAbout: () => void
  closeAbout: () => void

  releaseNotesOpen: boolean
  releaseNotesPending: { version: string | null; improvements: string[] } | null
  openReleaseNotes: (pending?: { version: string | null; improvements: string[] } | null) => void
  closeReleaseNotes: () => void

  createModalOpen: boolean
  pinToEdit: string | null
  openCreateModal: (pinId?: string) => void
  closeCreateModal: () => void

  /** Modo "toca el mapa para fijar ubicación" antes de abrir el formulario */
  pickingLocation: boolean
  draftPinType: DraftPinType
  startPickingLocation: (type?: DraftPinType) => void
  cancelPickingLocation: () => void
  draftLocation: DraftLocation | null
  setDraftLocation: (loc: DraftLocation) => void

  /** ID del pin que se está moviendo actualmente (reubicación) */
  movingPinId: string | null
  startMovingPin: (id: string) => void
  cancelMovingPin: () => void

  selectedPinId: string | null
  selectPin: (id: string | null) => void
  /** Pin cuyos comentarios deben enfocarse al abrir su ficha en el mapa. */
  focusCommentsPinId: string | null
  openPinComments: (id: string) => void
  clearFocusComments: () => void

  selectedFacultyId: string | null
  selectFaculty: (id: string | null) => void

  /**
   * Planta que se está mirando, y en qué FACULTAD.
   *
   * La planta es de la facultad entera, no de un edificio. "Piso 2" quiere
   * decir el segundo piso de los cuatro edificios a la vez: los que lo tengan
   * enseñan lo suyo y el que no, nada. Atarla a un edificio hacía que cruzar de
   * uno a otro cambiara de piso solo, y dejaba al resto de la facultad
   * enseñando todos sus pisos superpuestos.
   *
   * Es una dimensión de la VISTA, no un filtro de contenido: por eso vive aquí
   * y no en filterStore. Un filtro sobrevive al cambiar de pantalla ("solo
   * comida"); esto se resetea al salir de la facultad, porque "estar en el piso
   * 3" no significa nada desde el Foro.
   *
   * `activeFloor` null = "Todo": cada edificio enseña su planta por defecto.
   */
  activeFacultyId: string | null
  activeFloor: number | null
  setActiveMappingFaculty: (facultyId: string | null, floor?: number | null) => void
  setActiveFloor: (floor: number | null) => void

  /**
   * Facultad por la que se está navegando por dentro ("cómo llegar" con grafo).
   * Mientras dure, el mapa no entra ni sale de facultades por zoom: la cámara
   * se mueve sola siguiendo la figura y eso no es la persona explorando.
   */
  indoorNavFacultyId: string | null
  setIndoorNavFaculty: (facultyId: string | null) => void

  /** Pisos del edificio separados en 3D ("vista explotada"). */
  explodedFloors: boolean
  setExplodedFloors: (v: boolean) => void

  /**
   * Edificio resaltado en azul en la vista 3D del mapa público.
   * Va separado de `placeFocus` porque enfocar un bloque en 3D no tiene que
   * abrir la hoja de posts encima del modelo.
   */
  focusedBuildingId: string | null
  setFocusedBuilding: (id: string | null) => void

  /** Edificios OSM de fondo en 3D: 'auto' deja solo la facultad; 'show' todo; 'hide' ninguno. */
  osmContextMode: OsmContextMode
  setOsmContextMode: (mode: OsmContextMode) => void

  /**
   * Edificio o área por el que se entró al feed de la facultad, para
   * preseleccionarlo en su filtro. No abre panel propio: ver `PlaceFocus`.
   */
  placeFocus: PlaceFocus | null
  setPlaceFocus: (place: PlaceFocus | null) => void

  toast: string | null
  /** Botón opcional del aviso; con él, el aviso sale abajo y dura más. */
  toastAction: { label: string; onClick: () => void } | null
  showToast: (msg: string, action?: { label: string; onClick: () => void }) => void
  clearToast: () => void

  viewMode: '2d' | '3d'
  setViewMode: (mode: '2d' | '3d') => void

  /** Admin-only: bypass all boundary restrictions for testing */
  devUnlockMap: boolean
  setDevUnlockMap: (v: boolean) => void
}

function initialTheme(): Theme {
  const stored = localStorage.getItem('udpmap.theme')
  if (stored === 'light' || stored === 'dark' || stored === 'system') return stored
  return 'system'
}

function applyTheme(theme: Theme) {
  if (theme === 'system') {
    const isDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
    document.documentElement.classList.toggle('dark', isDark)
  } else {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }
  localStorage.setItem('udpmap.theme', theme)
}

let toastTimer: ReturnType<typeof setTimeout> | undefined

// Cambia el sufijo de versión (p. ej. v2 → v3) cuando quieras volver a mostrar
// la bienvenida una sola vez a quienes ya la habían cerrado.
export const TUTORIAL_SEEN_KEY = 'udpmap.tutorial.v2'

export const useUIStore = create<UIState>((set) => {
  const theme = initialTheme()
  applyTheme(theme)
  return {
    theme,
    setTheme: (next) => {
      applyTheme(next)
      set({ theme: next })
    },

    campusId: localStorage.getItem('udpmap.campus') ?? 'ejercito',
    setCampusId: (id) => {
      localStorage.setItem('udpmap.campus', id)
      set({ campusId: id })
    },

    loginModalOpen: false,
    openLoginModal: () => set({ loginModalOpen: true }),
    closeLoginModal: () => set({ loginModalOpen: false }),

    profileSetupPreview: false,
    openProfileSetupPreview: () => set({ profileSetupPreview: true }),
    closeProfileSetupPreview: () => set({ profileSetupPreview: false }),

    tutorialOpen: localStorage.getItem(TUTORIAL_SEEN_KEY) !== 'true',
    openTutorial: () => set({ tutorialOpen: true }),
    closeTutorial: () => {
      localStorage.setItem(TUTORIAL_SEEN_KEY, 'true')
      set({ tutorialOpen: false })
    },

    aboutOpen: false,
    openAbout: () => set({ aboutOpen: true }),
    closeAbout: () => set({ aboutOpen: false }),

    releaseNotesOpen: false,
    releaseNotesPending: null,
    openReleaseNotes: (pending = null) =>
      set({ releaseNotesOpen: true, releaseNotesPending: pending ?? null }),
    closeReleaseNotes: () => set({ releaseNotesOpen: false, releaseNotesPending: null }),

    createModalOpen: false,
    pinToEdit: null,
    openCreateModal: (pinId) => set({ createModalOpen: true, pinToEdit: pinId ?? null }),
    closeCreateModal: () => set({ createModalOpen: false, pinToEdit: null, draftPinType: null }),

    pickingLocation: false,
    draftPinType: null,
    startPickingLocation: (type) =>
      set({
        pickingLocation: true,
        draftPinType: type ?? null,
        selectedPinId: null,
        createModalOpen: false,
      }),
    cancelPickingLocation: () => set({ pickingLocation: false, draftPinType: null }),
    draftLocation: null,
    setDraftLocation: (loc) =>
      set({ draftLocation: loc, pickingLocation: false, createModalOpen: true }),

    movingPinId: null,
    startMovingPin: (id) => set({ movingPinId: id, selectedPinId: null }),
    cancelMovingPin: () => set({ movingPinId: null }),

    selectedPinId: null,
    selectPin: (id) =>
      set({
        selectedPinId: id,
        selectedFacultyId: null,
        movingPinId: null,
        placeFocus: null,
        focusCommentsPinId: null,
      }),
    focusCommentsPinId: null,
    openPinComments: (id) =>
      set({
        selectedPinId: id,
        selectedFacultyId: null,
        movingPinId: null,
        placeFocus: null,
        focusCommentsPinId: id,
      }),
    clearFocusComments: () => set({ focusCommentsPinId: null }),

    selectedFacultyId: null,
    // Los dos paneles del mapa —el pin y la facultad— se excluyen entre sí: son
    // dos respuestas a la misma pregunta ("¿qué toqué?"), y enseñar las dos
    // deja una asomando por detrás de la otra.
    //
    // Cerrar la ficha (id null) también suelta el lugar enfocado: si no, al
    // reabrirla volvería filtrada por un edificio que ya nadie eligió.
    selectFaculty: (id) =>
      set({
        selectedFacultyId: id,
        selectedPinId: null,
        movingPinId: null,
        focusCommentsPinId: null,
        ...(id === null ? { placeFocus: null } : {}),
      }),

    activeFacultyId: null,
    activeFloor: null,
    // Los pisos separados son de la facultad que se miraba: entrar en otra no
    // la recibe ya explotada.
    setActiveMappingFaculty: (facultyId, floor = null) =>
      set((s) => ({
        activeFacultyId: facultyId,
        activeFloor: facultyId === null ? null : floor,
        explodedFloors: facultyId === s.activeFacultyId ? s.explodedFloors : false,
        focusedBuildingId: facultyId === s.activeFacultyId ? s.focusedBuildingId : null,
      })),
    setActiveFloor: (floor) => set({ activeFloor: floor }),

    indoorNavFacultyId: null,
    setIndoorNavFaculty: (facultyId) => set({ indoorNavFacultyId: facultyId }),

    explodedFloors: false,
    setExplodedFloors: (v) => set({ explodedFloors: v }),

    focusedBuildingId: null,
    setFocusedBuilding: (id) => set({ focusedBuildingId: id }),

    osmContextMode: 'auto',
    setOsmContextMode: (mode) => set({ osmContextMode: mode }),

    placeFocus: null,
    setPlaceFocus: (place) => set({ placeFocus: place }),

    toast: null,
    toastAction: null,
    showToast: (msg, action) => {
      clearTimeout(toastTimer)
      set({ toast: msg, toastAction: action ?? null })
      toastTimer = setTimeout(
        () => set({ toast: null }),
        action || msg.length > 80 ? 6500 : 3500,
      )
    },
    clearToast: () => set({ toast: null }),

    viewMode: '2d',
    setViewMode: (mode) => set({ viewMode: mode }),

    devUnlockMap: localStorage.getItem('udpmap.devUnlock') === 'true',
    setDevUnlockMap: (v) => {
      localStorage.setItem('udpmap.devUnlock', String(v))
      set({ devUnlockMap: v })
    },
  }
})

// Escuchar cambios del esquema de colores a nivel de sistema operativo
if (typeof window !== 'undefined' && window.matchMedia) {
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
  const handler = () => {
    if (useUIStore.getState().theme === 'system') {
      applyTheme('system')
    }
  }
  mediaQuery.addEventListener('change', handler)
}

/**
 * La facultad cuyo interior se está viendo en 3D: la de la navegación, o la
 * activa si se separaron los pisos. Lo leen el mapa (para apartar el 2D y las
 * cajas de OSM) y la escena interior (para dibujarlo).
 */
export function indoor3dFacultyId(
  state: Pick<
    UIState,
    'indoorNavFacultyId' | 'explodedFloors' | 'activeFacultyId' | 'viewMode'
  >,
) {
  return (
    state.indoorNavFacultyId ??
    (state.explodedFloors || state.viewMode === '3d' ? state.activeFacultyId : null)
  )
}
