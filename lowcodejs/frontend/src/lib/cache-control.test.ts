import { describe, expect, it } from 'vitest'

import { PRIVATE_CACHE_CONTROL, withPrivateCacheControl } from './cache-control'

describe('withPrivateCacheControl', () => {
  it('marks a response without cache header as private, no-store', () => {
    const response = withPrivateCacheControl(new Response('<html></html>'))
    expect(response.headers.get('Cache-Control')).toBe(PRIVATE_CACHE_CONTROL)
  })

  it('keeps the header a route set itself', () => {
    const response = withPrivateCacheControl(
      new Response('User-agent: *', {
        headers: { 'Cache-Control': 'public, max-age=3600' },
      }),
    )
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600')
  })

  it('works on a redirect, whose headers are immutable', () => {
    const response = withPrivateCacheControl(
      Response.redirect('https://example.com/', 307),
    )
    expect(response.headers.get('Cache-Control')).toBe(PRIVATE_CACHE_CONTROL)
    expect(response.status).toBe(307)
  })
})
