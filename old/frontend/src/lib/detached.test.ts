import { describe, expect, it, vi } from 'vitest'

import { HTTPError, HTTPStatus } from '#/integrations/tanstack-query/http'

import { detached, settle } from './detached'

describe('detached', () => {
  it('runs the task with the arguments and returns nothing', () => {
    const task = vi.fn<(page: number) => Promise<string>>(() =>
      Promise.resolve('ok'),
    )
    const handler = detached(task)

    expect(handler(2)).toBeUndefined()
    expect(task).toHaveBeenCalledWith(2)
  })

  it('settles a promise already created, returning nothing', () => {
    expect(settle(Promise.resolve('ok'))).toBeUndefined()
  })

  it('swallows the API error the mutation already showed', async () => {
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    try {
      detached(() =>
        Promise.reject(
          new HTTPError({
            status: HTTPStatus.BAD_REQUEST,
            code: 'X',
            message: 'x',
          }),
        ),
      )()
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(unhandled).not.toHaveBeenCalled()
    } finally {
      process.off('unhandledRejection', unhandled)
    }
  })
})
