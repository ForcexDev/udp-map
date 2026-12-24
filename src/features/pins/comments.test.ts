import { describe, expect, it, vi } from 'vitest'
import { buildCommentTree } from '@/shared/utils/comments'

vi.mock('@/shared/lib/supabase', () => ({
  supabase: null,
  isSupabaseConfigured: false,
  PHOTOS_BUCKET: 'pin-photos',
}))
const { addComment, deleteComment, fetchComments } = await import('./api')

describe('Respuestas de pines', () => {
  it('conserva la respuesta si se elimina la raíz e impide responder en otro pin', async () => {
    const pin = 'test-replies'
    const root = await addComment(pin, 'Hola', '1', 'A', null)
    await expect(addComment('otro', 'Hola', '2', 'B', null, root.id)).rejects.toThrow()
    const reply = await addComment(pin, 'Gracias', '2', 'B', null, root.id)
    expect(reply.parent_comment_id).toBe(root.id)
    await deleteComment(root.id, pin)
    expect(await fetchComments(pin)).toEqual([{ ...reply, parent_comment_id: null }])
    await deleteComment(reply.id, pin)
  })

  it('mantiene visible una rama aunque falte la raíz en la página', () => {
    const comment = {
      id: 'a',
      parent_comment_id: 'anterior',
      author_id: null,
      content: 'Hola',
      created_at: '',
    }
    const tree = buildCommentTree([comment, { ...comment, id: 'b', parent_comment_id: 'a' }])
    expect(tree).toHaveLength(1)
    expect(tree[0].replies[0].id).toBe('b')
  })
})
