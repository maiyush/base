import { describe, expect, it } from 'vitest'

import { HOST_COOKIE_PREFIX } from '#services/session/session.service'

describe('HOST_COOKIE_PREFIX', () => {
  it('outside production it does not prefix: without `Secure` the browser would refuse', () => {
    // The suite runs with NODE_ENV=test.
    expect(HOST_COOKIE_PREFIX).toBe('')
  })
})
