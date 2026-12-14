import { left } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import HTTPException from '#exceptions/http.exception'
import { TableRepository } from '#repositories/table/table.repository'
import type { TablePackageProvider } from '#services/table-package/table-package.service'
import TablePackageService from '#services/table-package/table-package.service'
import WorkspaceCloneService from '#services/workspace-clone/workspace-clone.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

/**
 * The package tool answers `Either`; the clone used to rethrow its `Left` as
 * an exception, so the refusal only reached the use-case through its global
 * `catch`. The refusal now travels as a value, and as a fact of the clone
 * (`WORKSPACE_PACKAGE_REFUSED`) carrying the tool's answer, which the use-case
 * translates (`backend.md` §5.3).
 */
const refusal = HTTPException.BadRequest(
  'ext_core.invalid_import_structure',
  'REFUSED_PACKAGE',
)

const refusingProvider: TablePackageProvider = {
  export: async () => left(refusal),
  import: async () => left(refusal),
  inspect: async () => refusal,
}

const REFUSED = { code: 'WORKSPACE_PACKAGE_REFUSED', refusal }

function buildClone(): WorkspaceCloneService {
  return configureServiceTest({
    service: WorkspaceCloneService,
    mocks: [
      provide(TablePackageService, {
        register: (): void => undefined,
        provider: (): TablePackageProvider => refusingProvider,
      }),
      provide(TableRepository, {
        listOfType: async (): Promise<Array<{ slug: string }>> => [
          { slug: 'clientes' },
        ],
      }),
    ],
  })
}

describe('workspace-clone > refusal from the package tool', () => {
  it('exportPlane returns the refusal as Left', async () => {
    const result = await buildClone().exportPlane({
      plane: null,
      owner: actorOf('owner'),
      exportType: 'structure',
    })
    expect(result.isLeft()).toBe(true)
    expect(result.value).toEqual(REFUSED)
  })

  it('importIntoPlane returns the refusal as Left', async () => {
    const result = await buildClone().importIntoPlane({
      plane: { _id: 'ws', dataDatabase: 'ws_data' },
      pkg: {},
      owner: actorOf('owner'),
    })
    expect(result.isLeft()).toBe(true)
    expect(result.value).toEqual(REFUSED)
  })

  it('inspectPackage returns the refusal as a fact', async () => {
    expect(await buildClone().inspectPackage({}, 'pt-BR')).toEqual(REFUSED)
  })
})
