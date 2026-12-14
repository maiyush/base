import { describe, expect, it } from 'vitest'

import type { WorkspaceCreateInput } from './workspace.entity'
import { Workspace } from './workspace.entity'

const AT = new Date('2026-10-16T12:00:00Z')

function input(
  overrides: Partial<WorkspaceCreateInput> = {},
): WorkspaceCreateInput {
  return {
    id: 'workspace-1',
    name: 'Cliente A',
    slug: 'cliente-a',
    description: null,
    owner: 'user-1',
    isDefault: false,
    installationDatabase: 'lowcode_data',
    ...overrides,
  }
}

function trashed(overrides: Partial<WorkspaceCreateInput> = {}): Workspace {
  const workspace = Workspace.create(input(overrides))
  const archived = workspace.archive(AT)
  if (archived.isLeft()) throw new Error(archived.value.code)
  return workspace
}

describe('Workspace.create', () => {
  it('derives its own database and storage prefix from the slug', () => {
    const state = Workspace.create(input()).snapshot()

    expect(state).toMatchObject({
      dataDatabase: 'lowcode_data_cliente_a',
      storagePrefix: 'cliente-a/',
      isDefault: false,
      trashed: false,
      trashedAt: null,
    })
  })

  it('makes the default workspace adopt the installation database and the empty prefix', () => {
    const state = Workspace.create(
      input({ slug: 'default', isDefault: true }),
    ).snapshot()

    expect(state.dataDatabase).toBe('lowcode_data')
    expect(state.storagePrefix).toBe('')
  })

  it('keeps a long slug within the 63-byte name limit', () => {
    const slug = 'a'.repeat(80)

    const state = Workspace.create(input({ slug })).snapshot()

    expect(Buffer.byteLength(state.dataDatabase)).toBeLessThanOrEqual(63)
    expect(state.storagePrefix).toBe(`${slug}/`)
  })
})

describe('Workspace.edit', () => {
  it('replaces the name and the description, leaving what is not given', () => {
    const workspace = Workspace.create(input({ description: 'antes' }))

    workspace.edit({ name: 'Cliente B' })
    expect(workspace.snapshot()).toMatchObject({
      name: 'Cliente B',
      description: 'antes',
    })

    workspace.edit({ description: null })
    expect(workspace.snapshot().description).toBeNull()
  })
})

describe('Workspace.slugConflict', () => {
  it('names a live holder as taken', () => {
    expect(Workspace.create(input()).slugConflict()).toEqual({
      code: 'WORKSPACE_SLUG_TAKEN',
    })
  })

  it('names a trashed holder apart: its data still exists', () => {
    expect(trashed().slugConflict()).toEqual({
      code: 'WORKSPACE_SLUG_TRASHED',
    })
  })
})

describe('Workspace.archive', () => {
  it('sends the workspace to the trash at the given instant', () => {
    const workspace = Workspace.create(input())

    const result = workspace.archive(AT)

    expect(result.isRight()).toBe(true)
    expect(workspace.snapshot()).toMatchObject({ trashed: true, trashedAt: AT })
  })

  it('refuses the default workspace, untouched', () => {
    const workspace = Workspace.create(input({ isDefault: true }))

    const result = workspace.archive(AT)

    expect(result.value).toEqual({ code: 'WORKSPACE_IS_DEFAULT' })
    expect(workspace.snapshot().trashed).toBe(false)
  })

  it('refuses archiving twice, keeping the first instant', () => {
    const workspace = trashed()

    expect(workspace.archive(new Date()).value).toEqual({
      code: 'WORKSPACE_ALREADY_TRASHED',
    })
    expect(workspace.snapshot().trashedAt).toEqual(AT)
  })
})

describe('Workspace.archivedSince and restoreFromTrash', () => {
  it('answers the archive instant, and the epoch without one', () => {
    expect(trashed().archivedSince()).toEqual(AT)
    expect(Workspace.create(input()).archivedSince()).toEqual(new Date(0))
  })

  it('takes the workspace out of the trash', () => {
    const workspace = trashed()

    expect(workspace.restoreFromTrash().isRight()).toBe(true)

    expect(workspace.snapshot()).toMatchObject({
      trashed: false,
      trashedAt: null,
    })
  })

  it('refuses restoring a live workspace', () => {
    expect(Workspace.create(input()).restoreFromTrash().value).toEqual({
      code: 'WORKSPACE_NOT_TRASHED',
    })
  })
})

describe('Workspace.ensurePurgeable', () => {
  it('lets a trashed workspace with its own database go', () => {
    expect(trashed().ensurePurgeable('lowcode_data').isRight()).toBe(true)
  })

  it('refuses a live workspace first', () => {
    const result = Workspace.create(input()).ensurePurgeable('lowcode_data')

    expect(result.value).toEqual({ code: 'WORKSPACE_NOT_TRASHED' })
  })

  it('refuses a trashed workspace on the installation database', () => {
    const workspace = Workspace.restore({
      ...trashed().snapshot(),
      dataDatabase: 'lowcode_data',
    })

    expect(workspace.ensurePurgeable('lowcode_data').value).toEqual({
      code: 'WORKSPACE_IS_DEFAULT',
    })
  })

  it('refuses a default workspace marked as trashed by hand', () => {
    const workspace = Workspace.restore({
      ...trashed().snapshot(),
      isDefault: true,
    })

    expect(workspace.ensurePurgeable('lowcode_data').value).toEqual({
      code: 'WORKSPACE_IS_DEFAULT',
    })
  })
})

describe('Workspace default mark and plane', () => {
  it('marks and unmarks the default', () => {
    const workspace = Workspace.create(input())

    workspace.markDefault()
    expect(workspace.isDefault).toBe(true)

    workspace.unmarkDefault()
    expect(workspace.isDefault).toBe(false)
  })

  it('exposes the data plane the tenant scope enters', () => {
    expect(Workspace.create(input()).plane()).toEqual({
      _id: 'workspace-1',
      dataDatabase: 'lowcode_data_cliente_a',
      storagePrefix: 'cliente-a/',
    })
  })
})
