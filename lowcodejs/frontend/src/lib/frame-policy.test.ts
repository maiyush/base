import { describe, expect, it } from 'vitest'

import { framingHeadersFor } from './frame-policy'

describe('frame policy', () => {
  it('lets any site frame the table page the embed code points at', () => {
    for (const path of [
      '/tables/clientes',
      '/tables/clientes/',
      '/w/acme/tables/clientes',
    ]) {
      const headers = framingHeadersFor(path)
      expect(headers['Content-Security-Policy']).toBe('frame-ancestors *')
      expect(headers['X-Frame-Options']).toBeUndefined()
    }
  })

  it('keeps every other page unframeable', () => {
    for (const path of [
      '/',
      '/settings',
      '/tables',
      '/tables/new',
      '/tables/clone',
      '/w/acme/tables/create',
      '/tables/clientes/detail',
      '/tables/clientes/registro-1',
      '/w/acme/users',
    ]) {
      const headers = framingHeadersFor(path)
      expect(headers['X-Frame-Options']).toBe('DENY')
      expect(headers['Content-Security-Policy']).toBe("frame-ancestors 'none'")
    }
  })
})
