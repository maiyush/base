import { right } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import type { WorkspaceScopeInput } from '#core/tenant-scope'
import HTTPException from '#exceptions/http.exception'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'
import WorkspaceService from '#services/workspace/workspace.service'
import type { WorkspaceCloneError } from '#services/workspace-clone/workspace-clone.service'
import WorkspaceCloneService from '#services/workspace-clone/workspace-clone.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  seedTrashedWorkspace,
  seedWorkspace,
  workspaceServiceFor,
} from '#tests/workspace-fixtures'

import AdministratorWorkspaceImportUseCase from './import.use-case'

type Body = Parameters<AdministratorWorkspaceImportUseCase['execute']>[0]

function setup(options: { readonly invalidPackage?: boolean } = {}): {
  readonly workspaces: WorkspaceMemoryRepository
  readonly imported: WorkspaceScopeInput[]
  readonly useCase: AdministratorWorkspaceImportUseCase
} {
  const workspaces = new WorkspaceMemoryRepository()
  const members = new WorkspaceMemberMemoryRepository()
  const imported: WorkspaceScopeInput[] = []
  const useCase = configureServiceTest({
    service: AdministratorWorkspaceImportUseCase,
    mocks: [
      provide(WorkspaceRepository, workspaces),
      provide(WorkspaceService, workspaceServiceFor(workspaces, members)),
      provide(TableLifecycleService, {
        ensureDatabase: async (): Promise<void> => undefined,
      }),
      provide(WorkspaceCloneService, {
        inspectPackage: (): WorkspaceCloneError | null => {
          if (!options.invalidPackage) return null
          return {
            code: 'WORKSPACE_PACKAGE_REFUSED',
            refusal: HTTPException.BadRequest(
              'ext_core.invalid_import_structure',
              'INVALID_PACKAGE',
            ),
          }
        },
        importIntoPlane: async (input: {
          plane: WorkspaceScopeInput
        }): Promise<ReturnType<typeof right>> => {
          imported.push(input.plane)
          return right({ tables: 2, fields: 5, menus: 1 })
        },
      }),
    ],
  })
  return { workspaces, imported, useCase }
}

function body(overrides: Partial<Body> = {}): Body {
  return {
    name: 'Importado',
    slug: 'importado',
    package: { version: 1 },
    actor: actorOf('actor-1'),
    ...overrides,
  }
}

describe('workspaces > import', () => {
  it('creates the workspace and applies the package inside it', async () => {
    const { workspaces, imported, useCase } = setup()

    const result = await useCase.execute(body())

    const created = await workspaces.findBySlug('importado')
    expect(result.value).toMatchObject({
      slug: 'importado',
      imported: { tables: 2, fields: 5, menus: 1 },
    })
    expect(imported).toEqual([created?.plane()])
  })

  it('creates an empty workspace for an empty package', async () => {
    const { workspaces, imported, useCase } = setup()

    const result = await useCase.execute(body({ package: null }))

    expect(result.value).toMatchObject({
      imported: { tables: 0, fields: 0, menus: 0 },
    })
    expect(await workspaces.findBySlug('importado')).not.toBeNull()
    expect(imported).toEqual([])
  })

  it('answers 409 naming the archived workspace that still holds the slug', async () => {
    const { workspaces, useCase } = setup()
    await seedTrashedWorkspace(workspaces, { slug: 'importado' })

    const result = await useCase.execute(body())

    expect(result.value).toMatchObject({
      status: 409,
      code: 'WORKSPACE_SLUG_TRASHED',
      message: expect.stringContaining('ambiente arquivado'),
    })
  })

  it('answers 409 when a live workspace holds the slug', async () => {
    const { workspaces, useCase } = setup()
    await seedWorkspace(workspaces, { slug: 'importado' })

    const result = await useCase.execute(body())

    expect(result.value).toMatchObject({
      status: 409,
      code: 'WORKSPACE_ALREADY_EXISTS',
    })
  })

  it('refuses an invalid package before creating the workspace', async () => {
    const { workspaces, useCase } = setup({ invalidPackage: true })

    const result = await useCase.execute(body())

    expect(result.value).toMatchObject({ status: 400 })
    expect(await workspaces.findBySlug('importado')).toBeNull()
  })
})
