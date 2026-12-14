import {
  FIELD_TYPE,
  TABLE_PERMISSION,
  TABLE_IMPORT_EXTENSION,
  TABLE_IMPORT_ON_MISSING,
  TABLE_IMPORT_RELATION_MODE,
} from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  type AuthenticatedUser,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  analyze,
  CLIENTS_CSV,
  clientsCommit,
  upload,
} from '#tests/table-import-api-fixtures'

/**
 * The `POST /tables/imports/:importId/commit` route **has no `:slug`**:
 * `TableAccessMiddleware` only checks the global `CREATE_TABLE` capability. The
 * body's `relation.targetTableId` chose any table of the environment, and the
 * worker read its rows (`findManyByFieldValues`) and, with `onMissing:
 * CREATE`, wrote new rows into it.
 */
describe('E2E File Import Relation Target Access', () => {
  beforeEach(async () => {
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.tableImports.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
      await stores.userGroups.collection().deleteMany({})
    })
  })

  /** A table of another owner, without a binding: `permissions: null` denies everything. */
  async function seedVictimTable(ownerId: string): Promise<string> {
    const field = await stores.fields.create({
      name: 'Nome',
      slug: 'nome',
      type: FIELD_TYPE.TEXT_SHORT,
      multiple: false,
    })

    const table = await stores.tables.create({
      name: 'Clientes',
      slug: 'clientes',
      type: 'TABLE',
      style: 'LIST',
      owner: ownerId,
      permissions: null,
      fields: [field._id],
      fieldOrderList: [String(field._id)],
      fieldOrderForm: [String(field._id)],
    })

    return String(table._id)
  }

  async function seedImport(ownerId: string): Promise<string> {
    const document = await stores.tableImports.collection().insertOne({
      file: {
        name: 'planilha.csv',
        size: 10,
        extension: TABLE_IMPORT_EXTENSION.CSV,
      },
      owner: ownerId,
      totalRows: 1,
    })

    return String(document.insertedId)
  }

  function commitBody(
    targetTableId: string,
    onMissing: string,
  ): Record<string, unknown> {
    return {
      listName: 'Pedidos',
      headerRowIndex: 0,
      columns: [
        {
          index: 0,
          name: 'Cliente',
          type: FIELD_TYPE.RELATIONSHIP,
          included: true,
          relation: {
            mode: TABLE_IMPORT_RELATION_MODE.LINK_EXISTING,
            targetTableId,
            onMissing,
          },
        },
      ],
    }
  }

  async function intruder(email: string): Promise<AuthenticatedUser> {
    return createAuthenticatedUserInGroup({
      groupSlug: 'importador-planilha',
      groupName: 'Importador de planilha',
      permissionSlugs: [
        TABLE_PERMISSION.CREATE_TABLE,
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.CREATE_FIELD,
      ],
      email,
    })
  }

  it('refuses the commit that writes a row to a foreign table (onMissing CREATE)', async () => {
    const master = await createAuthenticatedUser()
    const victimId = await seedVictimTable(master.user._id)

    const attacker = await intruder('import-create@lowcodejs.test')
    const importId = await seedImport(attacker.user._id)

    const response = await supertest(kernel.server)
      .post(`/tables/imports/${importId}/commit`)
      .set('Cookie', attacker.cookies)
      .send(commitBody(victimId, TABLE_IMPORT_ON_MISSING.CREATE))

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('TABLE_NOT_FOUND')
  })

  it('also refuses with onMissing LEAVE_EMPTY: the read comes before the write', async () => {
    const master = await createAuthenticatedUser()
    const victimId = await seedVictimTable(master.user._id)

    const attacker = await intruder('import-leave@lowcodejs.test')
    const importId = await seedImport(attacker.user._id)

    const response = await supertest(kernel.server)
      .post(`/tables/imports/${importId}/commit`)
      .set('Cookie', attacker.cookies)
      .send(commitBody(victimId, TABLE_IMPORT_ON_MISSING.LEAVE_EMPTY))

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('TABLE_NOT_FOUND')
  })
})

/**
 * The commit over the session of a real upload (TBL-09 of the API suite). The
 * job completion stays out: the queue worker starts in `bin/server.ts`, not
 * in the kernel the e2e turns on.
 */
describe('E2E File Import Commit', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await stores.tableImports.collection().deleteMany({})
  })

  async function uploadedClients(cookies: string[]): Promise<string> {
    const uploaded = await upload(cookies, CLIENTS_CSV, 'clientes.csv').expect(
      201,
    )
    await analyze(cookies, uploaded.body.importId, 0).expect(200)
    return String(uploaded.body.importId)
  }

  function commit(
    cookies: string[],
    importId: string,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server)
      .post(`/tables/imports/${importId}/commit`)
      .set('Cookie', cookies)
      .send(body)
  }

  it('accepts with 202 and repeating the commit returns the same job', async () => {
    const { cookies } = await createAuthenticatedUser()
    const importId = await uploadedClients(cookies)

    const first = await commit(
      cookies,
      importId,
      clientsCommit('Clientes Importados'),
    )
    const again = await commit(
      cookies,
      importId,
      clientsCommit('Clientes Importados'),
    )

    expect(first.statusCode).toBe(202)
    expect(first.body.importId).toBe(importId)
    expect(again.statusCode).toBe(202)
    expect(again.body.jobId).toBe(first.body.jobId)
  })

  it('400 FILE_IMPORT_NO_FIELDS without an included column and 409 for a repeated name', async () => {
    const { cookies } = await createAuthenticatedUser()
    const importId = await uploadedClients(cookies)
    const base = clientsCommit('Commit Neg')

    const none = await commit(cookies, importId, {
      ...base,
      columns: base.columns.map((column) => ({ ...column, included: false })),
    })
    const duplicated = await commit(cookies, importId, {
      ...base,
      columns: [
        base.columns[0],
        { ...base.columns[1], name: 'nome', format: null },
      ],
    })

    expect(none.statusCode).toBe(400)
    expect(none.body.code).toBe('FILE_IMPORT_NO_FIELDS')
    expect(duplicated.statusCode).toBe(409)
    expect(duplicated.body.code).toBe('FILE_IMPORT_DUPLICATED_FIELD')
  })

  it('404 TABLE_NOT_FOUND for a relationship to a non-existent table', async () => {
    const { cookies } = await createAuthenticatedUser()
    const importId = await uploadedClients(cookies)
    const base = clientsCommit('Commit Fantasma')

    const response = await commit(cookies, importId, {
      ...base,
      columns: [
        base.columns[0],
        {
          index: 2,
          name: 'Cidade',
          type: FIELD_TYPE.RELATIONSHIP,
          relation: {
            mode: TABLE_IMPORT_RELATION_MODE.LINK_EXISTING,
            targetTableId: 'ffffffffffffffffffffffff',
            matchFieldId: 'ffffffffffffffffffffffff',
            onMissing: TABLE_IMPORT_ON_MISSING.LEAVE_EMPTY,
          },
        },
      ],
    })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('TABLE_NOT_FOUND')
  })

  it.each([
    ['nome vazio', { listName: '' }],
    ['sem colunas', { columns: [] }],
  ])('422 VALIDATION_ERROR for %s', async (_label, body) => {
    const { cookies } = await createAuthenticatedUser()
    const importId = await uploadedClients(cookies)

    const response = await commit(cookies, importId, {
      ...clientsCommit('Commit Invalido'),
      ...body,
    })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('404 FILE_IMPORT_NOT_FOUND for the session of another user', async () => {
    const owner = await createAuthenticatedUser()
    const importId = await uploadedClients(owner.cookies)
    const other = await createAuthenticatedUser({
      email: 'outro-importador@example.com',
    })

    const response = await commit(
      other.cookies,
      importId,
      clientsCommit('Alheio'),
    )

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('FILE_IMPORT_NOT_FOUND')
  })
})
