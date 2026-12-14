import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  analyze,
  CLIENTS_CSV,
  clientsCommit,
  upload,
} from '#tests/table-import-api-fixtures'

import WorkspaceTableImportRunUseCase from './run.use-case'

/**
 * The job the commit enqueues, run as the worker runs it: the use-case in the
 * installation plane (the commit enqueues with `workspace: null`), over the stored
 * session and file.
 */
describe('E2E Table File Import Run', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await stores.tableImports.collection().deleteMany({})
  })

  async function committedClients(
    cookies: string[],
    listName: string,
  ): Promise<string> {
    const uploaded = await upload(cookies, CLIENTS_CSV, 'clientes.csv').expect(
      201,
    )
    const importId = String(uploaded.body.importId)
    await analyze(cookies, importId, 0).expect(200)
    await supertest(kernel.server)
      .post(`/tables/imports/${importId}/commit`)
      .set('Cookie', cookies)
      .send(clientsCommit(listName))
      .expect(202)
    return importId
  }

  function run(
    importId: string,
    actorUserId: string,
  ): ReturnType<WorkspaceTableImportRunUseCase['execute']> {
    const useCase = getInstanceByToken<WorkspaceTableImportRunUseCase>(
      WorkspaceTableImportRunUseCase,
    )
    return TenantScope.runInPlane(null, () =>
      useCase.execute({
        importId,
        actorUserId,
        locale: 'pt-BR',
        onProgress: () => {},
      }),
    )
  }

  it('creates the table with the fields and the five rows', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const importId = await committedClients(cookies, 'Clientes Rodados')

    const result = await run(importId, user._id)

    expect(result.isRight()).toBe(true)
    expect(result.value).toMatchObject({ imported: 5, failed: 0, total: 5 })

    const table = await stores.tables
      .collection()
      .findOne({ slug: 'clientes-rodados' })
    expect(table).not.toBeNull()
  })

  it('does not run the session of another actor', async () => {
    const { cookies } = await createAuthenticatedUser()
    const importId = await committedClients(cookies, 'Clientes Alheios')
    const stranger = await createAuthenticatedUser({
      email: 'outro@lowcodejs.test',
    })

    const result = await run(importId, stranger.user._id)

    expect(result.isLeft()).toBe(true)
    expect(result.value).toMatchObject({ code: 'FILE_IMPORT_NOT_FOUND' })
  })
})
