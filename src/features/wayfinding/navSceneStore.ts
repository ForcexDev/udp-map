import { create } from 'zustand'

/**
 * Estado liviano de la escena de navegación para que `IndoorScene` y `MapView`
 * conozcan las facultades tocadas y si hay ruta trazada sin arrastrar el motor
 * de ruteo al bundle inicial de `/mapa`.
 */
export const useNavSceneStore = create<{
  touchedFacultyIds: string[]
  hasActiveRoute: boolean
  setTouchedFacultyIds: (ids: string[]) => void
  setHasActiveRoute: (hasRoute: boolean) => void
}>((set) => ({
  touchedFacultyIds: [],
  hasActiveRoute: false,
  setTouchedFacultyIds: (ids) =>
    set((prev) =>
      prev.touchedFacultyIds.length === ids.length &&
      prev.touchedFacultyIds.every((id, i) => id === ids[i])
        ? prev
        : { touchedFacultyIds: ids },
    ),
  setHasActiveRoute: (hasActiveRoute) =>
    set((prev) => (prev.hasActiveRoute === hasActiveRoute ? prev : { hasActiveRoute })),
}))
