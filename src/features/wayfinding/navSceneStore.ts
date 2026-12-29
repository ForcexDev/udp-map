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
  setTouchedFacultyIds: (ids) => set({ touchedFacultyIds: ids }),
}))
