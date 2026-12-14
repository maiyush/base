import { describe, expect, it } from 'vitest'

import {
  findExtension,
  hasExtensionEntry,
  loadExtensionEntry,
} from './extensions-registry'

describe('extensions registry', () => {
  it('knows the entries bundled under frontend/src/extensions', () => {
    expect(hasExtensionEntry('core', 'modules', 'welcome')).toBe(true)
    expect(hasExtensionEntry('apps', 'plugins', 'register-ip')).toBe(true)
  })

  it('has no entry for a wrong type or an unknown extension', () => {
    expect(hasExtensionEntry('core', 'tools', 'welcome')).toBe(false)
    expect(hasExtensionEntry('core', 'modules', 'missing')).toBe(false)
  })

  it('loads nothing for an extension without frontend code', async () => {
    expect(await loadExtensionEntry('core', 'modules', 'missing')).toBeNull()
  })

  it('finds an extension by package and id, and by type when given', () => {
    const extensions = [
      { pkg: 'core', extensionId: 'welcome', type: 'MODULE' },
      { pkg: 'core', extensionId: 'welcome', type: 'TOOL' },
      { pkg: 'apps', extensionId: 'welcome', type: 'MODULE' },
    ]

    expect(findExtension(extensions, 'core', 'welcome')).toBe(extensions[0])
    expect(findExtension(extensions, 'core', 'welcome', 'TOOL')).toBe(
      extensions[1],
    )
    expect(findExtension(extensions, 'core', 'missing')).toBeUndefined()
  })
})
