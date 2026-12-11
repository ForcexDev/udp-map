import { create } from 'zustand'

// ─────────────────────────────────────────────────────────────────────────────
// Deshacer lo que ya se GUARDÓ: crear, editar y borrar edificios, plantas,
// áreas y salas colocadas.
//
// `editorStore` ya deshace el borrador, pero eso termina al guardar. Lo que
// pasa después va a la base, y un error ahí (un edificio pisado, una planta
// borrada con sus salas) no tenía vuelta atrás. Cada operación guarda aquí su
// inversa, ya resuelta con los datos de antes; deshacer la ejecuta.
//
// Restaurar lo borrado crea filas nuevas con los mismos datos, no las mismas:
// las áreas reciben otro id, y lo que colgaba de ellas por id (el grafo de
// navegación, el `area_id` de un pin) no vuelve. Por eso la etiqueta lo dice.
// ─────────────────────────────────────────────────────────────────────────────

export interface UndoEntry {
  /** Qué se deshace, en pocas palabras: «crear el edificio V432». */
  label: string
  undo: () => Promise<void>
}

/** Bastan para corregir una sesión; más se volverían una pila de inversas viejas. */
const MAX_ENTRIES = 30

interface UndoStackState {
  entries: UndoEntry[]
  push: (entry: UndoEntry) => void
  /** Saca la última sin ejecutarla. Quien la ejecuta decide qué hacer si falla. */
  pop: () => UndoEntry | null
  clear: () => void
}

export const useUndoStack = create<UndoStackState>((set, get) => ({
  entries: [],
  push: (entry) => set({ entries: [...get().entries, entry].slice(-MAX_ENTRIES) }),
  pop: () => {
    const entries = get().entries
    const last = entries[entries.length - 1] ?? null
    if (last) set({ entries: entries.slice(0, -1) })
    return last
  },
  clear: () => set({ entries: [] }),
}))
