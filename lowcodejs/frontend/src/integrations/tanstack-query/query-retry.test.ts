import { describe, expect, it } from 'vitest'

import { HTTPError } from './http'
import { shouldRetryQuery } from './query-context'

/**
 * The retry predicate applied on both sides, and on SSR an API 5xx held the
 * HTML for three attempts with backoff before showing the error.
 */

const error500 = new HTTPError({
  message: 'x',
  status: 500,
  code: 'SERVER_ERROR',
})
const error404 = new HTTPError({ message: 'x', status: 404, code: 'NOT_FOUND' })

describe('shouldRetryQuery', () => {
  it('on the server it never retries, not even on 5xx', () => {
    expect(shouldRetryQuery(0, error500, true)).toBe(false)
  })

  it('in the browser 5xx retries up to three times', () => {
    expect(shouldRetryQuery(0, error500, false)).toBe(true)
    expect(shouldRetryQuery(3, error500, false)).toBe(false)
  })

  it('4xx does not retry anywhere', () => {
    expect(shouldRetryQuery(0, error404, false)).toBe(false)
  })
})
