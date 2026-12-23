import { beforeEach, describe, expect, it } from 'vitest'
import { useUndoStack } from './undoStack'

const entry = (label: string) => ({ label, undo: async () => {} })

describe('useUndoStack', () => {
  beforeEach(() => useUndoStack.getState().clear())

  it('deshace en orden inverso', () => {
    const { push, pop } = useUndoStack.getState()
    push(entry('crear A'))
    push(entry('borrar B'))
    expect(pop()?.label).toBe('borrar B')
    expect(pop()?.label).toBe('crear A')
    expect(pop()).toBeNull()
  })

  it('olvida las más antiguas pasado el límite', () => {
    const { push } = useUndoStack.getState()
    for (let i = 0; i < 40; i++) push(entry(`op ${i}`))
    const { entries } = useUndoStack.getState()
    expect(entries).toHaveLength(30)
    expect(entries[0].label).toBe('op 10')
  })
})
