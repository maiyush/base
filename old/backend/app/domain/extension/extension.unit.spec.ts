import { EXTENSION_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import type { ExtensionManifest } from './extension.entity'
import { Extension } from './extension.entity'

function manifest(
  overrides: Partial<ExtensionManifest> = {},
): ExtensionManifest {
  return {
    pkg: 'apps',
    type: EXTENSION_TYPE.PLUGIN,
    extensionId: 'hello',
    name: 'Hello',
    description: null,
    version: '1.0.0',
    author: null,
    icon: null,
    image: null,
    slots: [],
    route: null,
    configRoute: null,
    submenu: null,
    manifestSnapshot: {},
    requires: {},
    permissions: { view: [] },
    ...overrides,
  }
}

function registered(overrides: Partial<ExtensionManifest> = {}): Extension {
  return Extension.register({ ...manifest(overrides), id: 'ext-1' })
}

describe('Extension.register', () => {
  it('is born disabled, available and unbound', () => {
    expect(registered().snapshot()).toMatchObject({
      id: 'ext-1',
      enabled: false,
      available: true,
      tableScope: { mode: 'none', tableIds: [] },
      tableSettings: {},
      trashed: false,
    })
  })

  it('the core package is born enabled', () => {
    expect(registered({ pkg: 'core' }).snapshot().enabled).toBe(true)
  })
})

describe('Extension.refreshManifest', () => {
  it('takes the new manifest and keeps what the operator decided', () => {
    const extension = Extension.restore({
      ...registered().snapshot(),
      enabled: true,
      available: false,
      tableScope: { mode: 'specific', tableIds: ['t1'] },
      tableSettings: { t1: { a: 1 } },
    })

    extension.refreshManifest(manifest({ name: 'Hello 2', version: '2.0.0' }))

    expect(extension.snapshot()).toMatchObject({
      name: 'Hello 2',
      version: '2.0.0',
      available: true,
      enabled: true,
      tableScope: { mode: 'specific', tableIds: ['t1'] },
      tableSettings: { t1: { a: 1 } },
    })
  })
})

describe('Extension.ensureTableScoped', () => {
  it('accepts a plugin', () => {
    expect(registered().ensureTableScoped().isRight()).toBe(true)
  })

  it('refuses a module', () => {
    expect(
      registered({ type: EXTENSION_TYPE.MODULE }).ensureTableScoped().value,
    ).toEqual({ code: 'EXTENSION_NOT_A_PLUGIN' })
  })
})

describe('Extension.ensureBulkConfigurable', () => {
  it('accepts a plugin that declares itself a row access guard', () => {
    const extension = registered({
      manifestSnapshot: { placement: { kind: 'row-access-guard' } },
    })

    expect(extension.ensureBulkConfigurable().isRight()).toBe(true)
  })

  it('refuses a tool before looking at the manifest', () => {
    const extension = registered({
      type: EXTENSION_TYPE.TOOL,
      manifestSnapshot: { placement: { kind: 'row-access-guard' } },
    })

    expect(extension.ensureBulkConfigurable().value).toEqual({
      code: 'EXTENSION_NOT_A_PLUGIN',
    })
  })

  it.each([
    ['no placement', {}],
    ['slots placement', { placement: { slots: ['x'] } }],
    ['array placement', { placement: ['row-access-guard'] }],
  ])('refuses a plugin with %s', (_case, manifestSnapshot) => {
    expect(
      registered({ manifestSnapshot }).ensureBulkConfigurable().value,
    ).toEqual({ code: 'EXTENSION_NOT_A_ROW_GUARD' })
  })
})

describe('Extension getters', () => {
  it('derives the plugin key and the factory default', () => {
    const extension = registered({ pkg: 'core' })

    expect(extension.pluginKey).toBe('core:hello')
    expect(extension.isPlugin).toBe(true)
    expect(extension.factoryDefault).toEqual({
      enabled: true,
      tableScope: { mode: 'none', tableIds: [] },
      tableSettings: {},
    })
  })
})
