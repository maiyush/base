import { describe, expect, it } from 'vitest'

import { canPublishRepositoryCatalog } from './settings-constants'

describe('canPublishRepositoryCatalog', () => {
  it('shows the switch to MASTER in the default environment', () => {
    expect(canPublishRepositoryCatalog(true, { isDefault: true })).toBe(true)
  })

  it('hides it from MASTER in another environment', () => {
    expect(canPublishRepositoryCatalog(true, { isDefault: false })).toBe(false)
  })

  it('hides it from MASTER on the installation plane', () => {
    expect(canPublishRepositoryCatalog(true, null)).toBe(false)
  })

  it('hides it from any other role, even in the default environment', () => {
    expect(canPublishRepositoryCatalog(false, { isDefault: true })).toBe(false)
  })
})
