import { create } from 'zustand'

/**
 * Estado liviano de las facultades tocadas por la ruta activa para que
 * `IndoorScene` renderice losas 3D multi-facultad sin acoplar `uiStore` ni
 * importar `routeLayers.ts` en el bundle inicial de `/mapa`.
 */
export const useNavSceneStore = create<{
  touchedFacultyIds: string[]
  setTouchedFacultyIds: (ids: string[]) => void
}>((set) => ({
  touchedFacultyIds: [],
  setTouchedFacultyIds: (ids) =>
    set((prev) =>
      prev.touchedFacultyIds.length === ids.length &&
      prev.touchedFacultyIds.every((id, i) => id === ids[i])
        ? prev
        : { touchedFacultyIds: ids },
    ),
}))
