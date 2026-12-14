import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import HTTPException from '#exceptions/http.exception'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import type {
  WorkspaceCloneError,
  WorkspaceExportType,
  WorkspacePackage,
} from '#services/workspace-clone/workspace-clone.service'
import WorkspaceCloneService from '#services/workspace-clone/workspace-clone.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  seedTrashedWorkspace,
  seedWorkspace,
  WORKSPACE_NOW,
} from '#tests/workspace-fixtures'

import AdministratorWorkspaceExportUseCase from './export.use-case'

type Exported = Either<WorkspaceCloneError, WorkspacePackage | null>

function setup(exported: Exported = right(null)): {
  readonly workspaces: WorkspaceMemoryRepository
  readonly asked: WorkspaceExportType[]
  readonly useCase: AdministratorWorkspaceExportUseCase
} {
  const workspaces = new WorkspaceMemoryRepository()
  const asked: WorkspaceExportType[] = []
  const lookup = configureServiceTest({
    service: WorkspaceLookupService,
    mocks: [
      provide(WorkspaceRepository, workspaces),
      provide(WorkspaceMemberRepository, new WorkspaceMemberMemoryRepository()),
    ],
  })
  return {
    workspaces,
    asked,
    useCase: configureServiceTest({
      service: AdministratorWorkspaceExportUseCase,
      mocks: [
        provide(WorkspaceLookupService, lookup),
        provide(DateContract, new DateFake(WORKSPACE_NOW)),
        // The table-package tool is another module: answered at its contract.
        provide(WorkspaceCloneService, {
          exportPlane: async (input: {
            exportType: WorkspaceExportType
          }): Promise<Exported> => {
            asked.push(input.exportType)
            return exported
          },
        }),
      ],
    }),
  }
}

const ACTOR = { actor: actorOf('owner-1'), actorName: 'Ana' }

describe('workspaces > export', () => {
  it('exports the structure with the workspace identity beside the package', async () => {
    const { workspaces, asked, useCase } = setup()
    const workspace = await seedWorkspace(workspaces, {
      name: 'Cliente A',
      slug: 'cliente-a',
    })

    const result = await useCase.execute({ _id: workspace.id, ...ACTOR })

    expect(result.value).toEqual({
      workspace: { name: 'Cliente A', slug: 'cliente-a', description: null },
      exportType: 'structure',
      exportedAt: WORKSPACE_NOW.toISOString(),
      package: null,
    })
    expect(asked).toEqual(['structure'])
  })

  it('asks for the rows too when `rows` is true', async () => {
    const { workspaces, asked, useCase } = setup()
    const workspace = await seedWorkspace(workspaces)

    const result = await useCase.execute({
      _id: workspace.id,
      rows: true,
      ...ACTOR,
    })

    expect(result.value).toMatchObject({ exportType: 'full' })
    expect(asked).toEqual(['full'])
  })

  it('answers 404 for a workspace in the trash, without exporting', async () => {
    const { workspaces, asked, useCase } = setup()
    const workspace = await seedTrashedWorkspace(workspaces)

    const result = await useCase.execute({ _id: workspace.id, ...ACTOR })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'WORKSPACE_NOT_FOUND',
    })
    expect(asked).toEqual([])
  })

  it('answers the refusal of the package tool as it came', async () => {
    const refusal = HTTPException.Conflict(
      'ext_core.invalid_import_structure',
      'TABLE_PACKAGE_REFUSED',
    )
    const { workspaces, useCase } = setup(
      left({ code: 'WORKSPACE_PACKAGE_REFUSED', refusal }),
    )
    const workspace = await seedWorkspace(workspaces)

    const result = await useCase.execute({ _id: workspace.id, ...ACTOR })

    expect(result.value).toBe(refusal)
  })
})
