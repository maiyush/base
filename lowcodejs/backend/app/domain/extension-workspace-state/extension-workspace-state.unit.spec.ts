import { describe, expect, it } from 'vitest'

import type { ExtensionPlaneSource } from './extension-workspace-state.entity'
import { ExtensionWorkspaceState } from './extension-workspace-state.entity'

function state(
  source: Partial<ExtensionPlaneSource> = {},
): ExtensionWorkspaceState {
  return ExtensionWorkspaceState.of('ext-1', { enabled: false, ...source })
}

const UNBOUND = { available: true, plugin: true }

describe('ExtensionWorkspaceState.of', () => {
  it('missing scope and settings fall to empty', () => {
    expect(
      state({
        enabled: true,
        tableScope: null,
        tableSettings: null,
      }).snapshot(),
    ).toEqual({
      extension: 'ext-1',
      enabled: true,
      tableScope: { mode: 'none', tableIds: [] },
      tableSettings: {},
    })
  })
})

describe('ExtensionWorkspaceState.switchTo', () => {
  it('turns an available extension on', () => {
    const current = state()

    expect(current.switchTo(true, UNBOUND).isRight()).toBe(true)
    expect(current.snapshot().enabled).toBe(true)
  })

  it('refuses turning on an unavailable extension', () => {
    const current = state()

    expect(
      current.switchTo(true, { available: false, plugin: true }).value,
    ).toEqual({ code: 'EXTENSION_UNAVAILABLE' })
    expect(current.snapshot().enabled).toBe(false)
  })

  it('turns an unavailable extension off', () => {
    const current = state({ enabled: true })

    expect(
      current.switchTo(false, { available: false, plugin: true }).isRight(),
    ).toBe(true)
    expect(current.snapshot().enabled).toBe(false)
  })

  it.each([
    ['settings', { tableSettings: { t1: {} } }],
    ['scope all', { tableScope: { mode: 'all' as const, tableIds: [] } }],
    [
      'specific tables',
      { tableScope: { mode: 'specific' as const, tableIds: ['t1'] } },
    ],
  ])('refuses turning off a plugin bound by %s', (_case, binding) => {
    const current = state({ enabled: true, ...binding })

    expect(current.switchTo(false, UNBOUND).value).toEqual({
      code: 'EXTENSION_HAS_TABLE_BINDING',
    })
    expect(current.snapshot().enabled).toBe(true)
  })

  it('turns off a bound extension that is not a plugin', () => {
    const current = state({
      enabled: true,
      tableScope: { mode: 'all', tableIds: [] },
    })

    expect(
      current.switchTo(false, { available: true, plugin: false }).isRight(),
    ).toBe(true)
  })
})

describe('ExtensionWorkspaceState.scopeTo', () => {
  it('no table chosen is the same as unbinding, settings included', () => {
    const current = state({
      tableScope: { mode: 'specific', tableIds: ['t1'] },
      tableSettings: { t1: {} },
    })

    current.scopeTo(
      { mode: 'specific', tableIds: [] },
      { supportsScopeAll: false },
    )

    expect(current.snapshot()).toMatchObject({
      tableScope: { mode: 'none', tableIds: [] },
      tableSettings: {},
    })
  })

  it('specific keeps only the settings of the tables still in scope', () => {
    const current = state({ tableSettings: { t1: { a: 1 }, t2: { a: 2 } } })

    current.scopeTo(
      { mode: 'specific', tableIds: ['t2', 't3'] },
      { supportsScopeAll: false },
    )

    expect(current.snapshot()).toMatchObject({
      tableScope: { mode: 'specific', tableIds: ['t2', 't3'] },
      tableSettings: { t2: { a: 2 } },
    })
  })

  it('all keeps every setting when the guard supports it', () => {
    const current = state({ tableSettings: { t1: { a: 1 } } })

    expect(
      current
        .scopeTo({ mode: 'all', tableIds: [] }, { supportsScopeAll: true })
        .isRight(),
    ).toBe(true)
    expect(current.snapshot()).toMatchObject({
      tableScope: { mode: 'all', tableIds: [] },
      tableSettings: { t1: { a: 1 } },
    })
  })

  it('refuses all when the guard cannot enforce it, unchanged', () => {
    const current = state({
      tableScope: { mode: 'specific', tableIds: ['t1'] },
    })

    expect(
      current.scopeTo(
        { mode: 'all', tableIds: [] },
        { supportsScopeAll: false },
      ).value,
    ).toEqual({ code: 'TABLE_SCOPE_ALL_NOT_SUPPORTED' })
    expect(current.tableScope).toEqual({ mode: 'specific', tableIds: ['t1'] })
  })
})

describe('ExtensionWorkspaceState.bindTables', () => {
  it('adds the tables to the bound ones, as specific', () => {
    const current = state({
      tableScope: { mode: 'all', tableIds: ['t1'] },
      tableSettings: { t1: {}, t2: {}, t9: {} },
    })

    current.bindTables(['t2', 't1'])

    expect(current.snapshot()).toMatchObject({
      tableScope: { mode: 'specific', tableIds: ['t1', 't2'] },
      tableSettings: { t1: {}, t2: {} },
    })
  })
})

describe('ExtensionWorkspaceState.configureTable', () => {
  it('sets one table and keeps the others', () => {
    const current = state({ tableSettings: { t1: { a: 1 } } })

    current.configureTable('t2', { b: 2 })

    expect(current.snapshot().tableSettings).toEqual({
      t1: { a: 1 },
      t2: { b: 2 },
    })
  })
})

describe('ExtensionWorkspaceState.forgetTable', () => {
  it('takes the table out of the scope and the settings', () => {
    const current = state({
      tableScope: { mode: 'specific', tableIds: ['t1', 't2'] },
      tableSettings: { t1: {}, t2: {} },
    })

    current.forgetTable('t1')

    expect(current.snapshot()).toMatchObject({
      tableScope: { mode: 'specific', tableIds: ['t2'] },
      tableSettings: { t2: {} },
    })
  })
})
