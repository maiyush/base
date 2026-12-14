// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  SETUP_SECRET_HEADER,
  clearSetupSecret,
  readSetupSecret,
  setupSecretHeader,
  writeSetupSecret,
} from './setup-secret'

describe('setup secret', () => {
  afterEach(() => {
    window.sessionStorage.clear()
    vi.restoreAllMocks()
  })

  it('keeps the trimmed secret for the tab and sends it as a header', () => {
    writeSetupSecret('  s3cret  ')

    expect(readSetupSecret()).toBe('s3cret')
    expect(setupSecretHeader()).toEqual({ [SETUP_SECRET_HEADER]: 's3cret' })
  })

  it('sends no header before the secret is typed or after it is cleared', () => {
    expect(setupSecretHeader()).toEqual({})

    writeSetupSecret('s3cret')
    clearSetupSecret()

    expect(readSetupSecret()).toBeNull()
    expect(setupSecretHeader()).toEqual({})
  })

  it('survives a blocked storage instead of breaking the wizard', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    expect(() => writeSetupSecret('s3cret')).not.toThrow()
    expect(readSetupSecret()).toBeNull()
  })
})
