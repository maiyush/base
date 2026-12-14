import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

import { singleTrashFeedback } from './mutation-feedback'

const success = vi.fn<(title: string, data: unknown) => void>()

vi.mock('sonner', () => ({
  toast: {
    success: (title: string, data: unknown): void => success(title, data),
  },
}))

describe('singleTrashFeedback', () => {
  it('builds the three toasts in the singular, from the resource text', async () => {
    const feedback = singleTrashFeedback('group', ['groups'])
    const client = new QueryClient()
    const invalidate = vi.spyOn(client, 'invalidateQueries')

    for (const options of [
      feedback.trash<null, null>(),
      feedback.restore<null, null>(),
      feedback.remove<null, null>(),
    ]) {
      await options.onSuccess?.(null, null, undefined, {
        client,
        meta: undefined,
      })
    }

    expect(success.mock.calls).toEqual([
      [
        'Grupo enviado para lixeira.',
        { description: 'O grupo foi movido para a lixeira' },
      ],
      [
        'Grupo restaurado.',
        { description: 'O grupo foi restaurado da lixeira' },
      ],
      [
        'Grupo excluído permanentemente.',
        { description: 'O grupo foi excluído permanentemente' },
      ],
    ])
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['groups'] })
  })
})
