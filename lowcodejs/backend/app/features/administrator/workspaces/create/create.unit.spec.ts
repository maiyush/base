import { left, right } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import type { WorkspaceScopeInput } from '#core/tenant-scope'
import HTTPException from '#exceptions/http.exception'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'
import WorkspaceService from '#services/workspace/workspace.service'
import WorkspaceCloneService from '#services/workspace-clone/workspace-clone.service'
import WorkspacePurgeService from '#services/workspace-purge/workspace-purge.service'
import { Env } from '#start/env'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  seedTrashedWorkspace,
  seedWorkspace,
  workspaceServiceFor,
} from '#tests/workspace-fixtures'

import AdministratorWorkspaceCreateUseCase from './create.use-case'

type Body = Parameters<AdministratorWorkspaceCreateUseCase['execute']>[0]

/** What the clone boundary saw: the planes it exported from and imported to. */
type CloneLog = {
  exported: Array<WorkspaceScopeInput | null>
  imported: WorkspaceScopeInput[]
}

/** Where the steps after provisioning fail, to see the compensation. */
type Failure = 'none' | 'database' | 'import'

function setup(failure: Failure = 'none'): {
  readonly workspaces: WorkspaceMemoryRepository
  readonly members: WorkspaceMemberMemoryRepository
  readonly databases: string[]
  readonly clones: CloneLog
  readonly purged: WorkspaceScopeInput[]
  readonly useCase: AdministratorWorkspaceCreateUseCase
} {
  const workspaces = new WorkspaceMemoryRepository()
  const members = new WorkspaceMemberMemoryRepository()
  const databases: string[] = []
  const clones: CloneLog = { exported: [], imported: [] }
  const purged: WorkspaceScopeInput[] = []
  const useCase = configureServiceTest({
    service: AdministratorWorkspaceCreateUseCase,
    mocks: [
      provide(WorkspaceRepository, workspaces),
      provide(WorkspaceService, workspaceServiceFor(workspaces, members)),
      provide(TableLifecycleService, {
        ensureDatabase: async (name: string): Promise<void> => {
          if (failure === 'database') throw new Error('schema refused')
          databases.push(name)
        },
      }),
      provide(WorkspaceCloneService, {
        exportPlane: async (input: {
          plane: WorkspaceScopeInput | null
        }): Promise<ReturnType<typeof right>> => {
          clones.exported.push(input.plane)
          return right({ tables: [] })
        },
        inspectPackage: (): null => null,
        importIntoPlane: async (input: {
          plane: WorkspaceScopeInput
        }): Promise<ReturnType<typeof right>> => {
          clones.imported.push(input.plane)
          if (failure === 'import')
            return left({
              code: 'WORKSPACE_PACKAGE_REFUSED',
              refusal: HTTPException.BadRequest('pacote', 'PACKAGE_INVALID'),
            })
          return right({ tables: 0, fields: 0, menus: 0 })
        },
      }),
      provide(WorkspacePurgeService, {
        purge: async (plane: WorkspaceScopeInput): Promise<void> => {
          purged.push(plane)
        },
      }),
    ],
  })
  return { workspaces, members, databases, clones, purged, useCase }
}

function body(overrides: Partial<Body> = {}): Body {
  return {
    name: 'Cliente B',
    slug: 'cliente-b',
    actor: actorOf('actor-1'),
    ...overrides,
  }
}

describe('workspaces > create', () => {
  it('creates the workspace with its own database, owned by the actor as MASTER', async () => {
    const { workspaces, members, databases, useCase } = setup()

    const result = await useCase.execute(body())

    expect(result.isRight()).toBe(true)
    const created = await workspaces.findBySlug('cliente-b')
    expect(created?.snapshot()).toMatchObject({
      name: 'Cliente B',
      owner: 'actor-1',
      dataDatabase: `${Env.DB_DATA_DATABASE}_cliente_b`,
      storagePrefix: 'cliente-b/',
      isDefault: false,
    })
    const owner = await members.findActiveOf(created?.id ?? '', 'actor-1')
    expect(owner?.groups).toEqual([`MASTER-of-${created?.id}`])
    expect(databases).toEqual([`${Env.DB_DATA_DATABASE}_cliente_b`])
  })

  it('answers 409 when a live workspace holds the slug', async () => {
    const { workspaces, useCase } = setup()
    await seedWorkspace(workspaces, { slug: 'cliente-b' })

    const result = await useCase.execute(body())

    expect(result.value).toMatchObject({
      status: 409,
      code: 'WORKSPACE_ALREADY_EXISTS',
    })
    expect(await workspaces.slugs()).toEqual(['cliente-b'])
  })

  it('answers 409 naming the deleted workspace that still holds the slug', async () => {
    const { workspaces, useCase } = setup()
    await seedTrashedWorkspace(workspaces, { slug: 'cliente-b' })

    const result = await useCase.execute(body())

    expect(result.value).toMatchObject({
      status: 409,
      code: 'WORKSPACE_SLUG_TRASHED',
      message: expect.stringContaining('ambiente excluído'),
    })
  })

  it('answers 404 for a clone source in the trash, creating nothing', async () => {
    const { workspaces, useCase } = setup()
    const source = await seedTrashedWorkspace(workspaces, { slug: 'origem' })

    const result = await useCase.execute(body({ cloneFrom: source.id }))

    expect(result.value).toMatchObject({
      status: 404,
      code: 'WORKSPACE_CLONE_SOURCE_NOT_FOUND',
    })
    expect(await workspaces.findBySlug('cliente-b')).toBeNull()
  })

  it('copies the structure from the source plane into the new one', async () => {
    const { workspaces, clones, useCase } = setup()
    const source = await seedWorkspace(workspaces, { slug: 'origem' })

    await useCase.execute(body({ cloneFrom: source.id }))

    const created = await workspaces.findBySlug('cliente-b')
    expect(clones.exported).toEqual([source.plane()])
    expect(clones.imported).toEqual([created?.plane()])
  })

  it('clones the installation for a null source', async () => {
    const { clones, useCase } = setup()

    await useCase.execute(body({ cloneFrom: null }))

    expect(clones.exported).toEqual([null])
  })

  // The environment spans the system database, the data database and the
  // storage: no transaction covers them, so what failed after the provision is
  // undone, and the slug is free again (`backend.md` §4.2).
  it('undoes the provisioned workspace when the import refuses the package', async () => {
    const { workspaces, purged, useCase } = setup('import')
    const source = await seedWorkspace(workspaces, { slug: 'origem' })

    const result = await useCase.execute(body({ cloneFrom: source.id }))

    expect(result.value).toMatchObject({ code: 'PACKAGE_INVALID' })
    expect(purged.map((plane) => plane.dataDatabase)).toHaveLength(1)
    expect(purged[0]?._id).not.toBe(source.id)
  })

  it('undoes the provisioned workspace when the data database fails', async () => {
    const { purged, useCase } = setup('database')

    const result = await useCase.execute(body())

    expect(result.value).toMatchObject({
      status: 500,
      code: 'ADMINISTRATOR_WORKSPACE_CREATE_ERROR',
    })
    expect(purged).toHaveLength(1)
  })

  it('purges nothing when the create succeeds', async () => {
    const { purged, useCase } = setup()

    await useCase.execute(body())

    expect(purged).toEqual([])
  })
})
