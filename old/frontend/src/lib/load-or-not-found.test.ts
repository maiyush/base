import { describe, expect, it } from 'vitest'

import { HTTPError, HTTPStatus } from '#/integrations/tanstack-query/http'

import { loadOrNotFound } from './load-or-not-found'

function apiError(status: number): HTTPError {
  return new HTTPError({ message: 'Da API', status, code: 'X' })
}

describe('loadOrNotFound', () => {
  it('turns a 404 into notFound', async () => {
    await expect(
      loadOrNotFound(Promise.reject(apiError(HTTPStatus.NOT_FOUND))),
    ).rejects.toMatchObject({ isNotFound: true })
  })

  it('rethrows 403 and 5xx untouched', async () => {
    const forbidden = apiError(403)
    const serverError = apiError(500)
    await expect(loadOrNotFound(Promise.reject(forbidden))).rejects.toBe(
      forbidden,
    )
    await expect(loadOrNotFound(Promise.reject(serverError))).rejects.toBe(
      serverError,
    )
  })

  it('rethrows a non-HTTP error untouched', async () => {
    const bug = new TypeError('x')
    await expect(loadOrNotFound(Promise.reject(bug))).rejects.toBe(bug)
  })

  it('resolves the loaded value', async () => {
    await expect(loadOrNotFound(Promise.resolve(1))).resolves.toBe(1)
  })
})
