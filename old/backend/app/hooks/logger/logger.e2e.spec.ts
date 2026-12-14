import {
  LOGGER_ACTION_TYPE,
  LOGGER_OBJECT_TYPE,
  MENU_ITEM_TYPE,
} from '@lowcodejs/shared'
import type { Logger } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  cleanDatabase,
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createIsolatedWorkspace,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  addRow,
  MINIMAL_TABLE_PUT,
  provisionTable,
} from '#tests/table-api-fixtures'

/**
 * Fastify's `onResponse` runs after the response reaches supertest,
 * so the document may not exist yet at the moment of the `expect`.
 */
async function waitForLog(object: Logger['object']): Promise<Logger> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    // No plane filter: the log of an environment action is born in its plane.
    const log = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.loggers
        .collection()
        .findOne({ object }, { sort: { createdAt: -1 } }),
    )
    if (log) return stores.loggers.entity(log)

    await new Promise((resolve) => setTimeout(resolve, 50))
  }

  throw new Error(`Nenhum log de ${object} foi gravado`)
}

describe('E2E Logger Hook', () => {
  beforeEach(async () => {
    await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.loggers.collection().deleteMany({}),
    )
    await cleanDatabase()
    await stores.menus.collection().deleteMany({})
  })

  describe('PUT /profile', () => {
    it('stores neither the current nor the new password in the audit log', async () => {
      const currentPassword = 'password123'
      const newPassword = 'NovaSenha#2026'
      const { cookies, user } = await createAuthenticatedUser({
        password: currentPassword,
      })

      const response = await supertest(kernel.server)
        .put('/profile')
        .set('Cookie', cookies)
        .send({
          name: 'Nome Atualizado',
          email: user.email,
          allowPasswordChange: true,
          currentPassword,
          newPassword,
        })

      expect(response.statusCode).toBe(200)

      const log = await waitForLog(LOGGER_OBJECT_TYPE.PROFILE)
      const content = JSON.stringify(log.content)

      expect(content).not.toContain(newPassword)
      expect(content).not.toContain(currentPassword)
    })

    it('swaps the value of the field outside the allowlist for the marker', async () => {
      const currentPassword = 'password123'
      const { cookies, user } = await createAuthenticatedUser({
        password: currentPassword,
      })

      const response = await supertest(kernel.server)
        .put('/profile')
        .set('Cookie', cookies)
        .send({
          name: 'Nome Atualizado',
          email: user.email,
          allowPasswordChange: true,
          currentPassword,
          newPassword: 'NovaSenha#2026',
        })

      expect(response.statusCode).toBe(200)

      const log = await waitForLog(LOGGER_OBJECT_TYPE.PROFILE)

      // The key stays for the log to say the field came; the value does not.
      expect(log.content?.body).toMatchObject({
        currentPassword: '[redacted]',
        newPassword: '[redacted]',
        allowPasswordChange: '[redacted]',
      })
    })

    it('keeps in the log the fields the route allowlist allows', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .put('/profile')
        .set('Cookie', cookies)
        .send({
          name: 'Nome Atualizado',
          email: user.email,
          allowPasswordChange: false,
        })

      expect(response.statusCode).toBe(200)

      const log = await waitForLog(LOGGER_OBJECT_TYPE.PROFILE)

      expect(log.content?.body).toMatchObject({
        name: 'Nome Atualizado',
        email: user.email,
      })
      // Outside the route allowlist: the raw value does not reach the document.
      expect(log.content?.body).not.toHaveProperty('allowPasswordChange', false)
    })
  })

  /**
   * `X-Skip-Log` removed from the audit any request of any client --
   * a DELETE included. What decides what is not audited is the route.
   */
  it('the X-Skip-Log header does not take a write out of the audit', async () => {
    const { cookies, user } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .put('/profile')
      .set('Cookie', cookies)
      .set('X-Skip-Log', 'true')
      .send({ name: 'Escondido', email: user.email })

    expect(response.statusCode).toBe(200)
    const log = await waitForLog(LOGGER_OBJECT_TYPE.PROFILE)
    expect(log).toBeTruthy()
  })

  /**
   * The Settings "Testar conexao" is a diagnosis: it came out in the history as
   * "Criacao / Configuracao / ID test-connection".
   */
  it('testing the connection does not enter the history', async () => {
    const { cookies, user } = await createAuthenticatedUser()

    await supertest(kernel.server)
      .post('/setting/test-connection')
      .set('Cookie', cookies)
      .send({ target: 'storage' })
    // An audited write afterwards, to know the hook has already passed.
    await supertest(kernel.server)
      .put('/profile')
      .set('Cookie', cookies)
      .send({ name: 'Depois do teste', email: user.email })
    await waitForLog(LOGGER_OBJECT_TYPE.PROFILE)

    const settingLogs = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.loggers
        .collection()
        .countDocuments({ object: LOGGER_OBJECT_TYPE.SETTING }),
    )
    expect(settingLogs).toBe(0)
  })

  /**
   * Archiving an environment (`PATCH /workspaces/:_id/archive`) stores ARCHIVE, not the
   * TRASH of the other trash routes: the environment takes the memberships along.
   */
  it('archiving an environment writes the ARCHIVE action', async () => {
    const master = await createAuthenticatedUser()
    const beta = await createIsolatedWorkspace({
      slug: 'log-archive-beta',
      permissionSlugs: [],
    })

    const response = await supertest(kernel.server)
      .patch(`/workspaces/${beta.workspace._id}/archive`)
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)

    expect(response.statusCode).toBe(204)

    const log = await waitForLog(LOGGER_OBJECT_TYPE.WORKSPACE)
    expect(log.action).toBe(LOGGER_ACTION_TYPE.ARCHIVE)
    expect(log.object_id).toBe(String(beta.workspace._id))
  })

  /**
   * A bulk trash is a PATCH, and the history showed it as "Edicao" with the
   * list of ids.
   */
  it('menu bulk-archive writes the TRASH action', async () => {
    const { cookies } = await createAuthenticatedUser()

    const menus = await Promise.all(
      ['c', 'd'].map((slug) =>
        stores.menus.create({
          name: slug.toUpperCase(),
          slug,
          type: MENU_ITEM_TYPE.PAGE,
        }),
      ),
    )
    const ids = menus.map((menu) => String(menu._id))

    const response = await supertest(kernel.server)
      .patch('/menu/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids })

    expect(response.statusCode).toBe(200)

    const log = await waitForLog(LOGGER_OBJECT_TYPE.MENU)
    expect(log.action).toBe(LOGGER_ACTION_TYPE.TRASH)
  })

  /**
   * The batch route has no `:_id`: the log came out with no id at all. The targets come from the
   * body, which also starts entering the log (only the `ids` key).
   */
  it('menu bulk-delete writes the body ids', async () => {
    const { cookies } = await createAuthenticatedUser()

    const menus = await Promise.all(
      ['a', 'b'].map((slug) =>
        stores.menus.create({
          name: slug.toUpperCase(),
          slug,
          type: MENU_ITEM_TYPE.PAGE,
          trashed: true,
          trashedAt: new Date(),
        }),
      ),
    )
    const ids = menus.map((menu) => String(menu._id))

    const response = await supertest(kernel.server)
      .delete('/menu/bulk-delete')
      .set('Cookie', cookies)
      .send({ ids })

    expect(response.statusCode).toBe(200)

    const log = await waitForLog(LOGGER_OBJECT_TYPE.MENU)
    expect(log.action).toBe(LOGGER_ACTION_TYPE.DELETE)
    expect(log.object_id).toBe(ids.join(','))
    expect(log.content?.body).toMatchObject({ ids })
  })
})

/**
 * The audit of the writes through the route in the API suite (LOG-01): the table
 * CREATE comes out with url, body and a lean user and is found by the search; the row
 * UPDATE carries creator, updater and the object dates; the password comes out redacted,
 * authentication is not audited and the write that failed does not become an entry.
 */
describe('E2E Logger Hook audit trail', () => {
  beforeEach(async () => {
    await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.loggers.collection().deleteMany({}),
    )
    await resetTableSuite({ dynamic: true })
  })

  type AuditEntry = {
    _id: string
    action: string
    object: string
    url: string
    user?: Record<string, unknown>
    creator?: { _id: string }
    updater?: { _id: string }
    objectCreatedAt?: string
    objectUpdatedAt?: string
    content?: { body?: { name?: string } }
  }

  async function search(
    cookies: string[],
    query: Record<string, string>,
  ): Promise<AuditEntry[]> {
    const response = await supertest(kernel.server)
      .get('/logs/paginated')
      .query({ perPage: 100, ...query })
      .set('Cookie', cookies)
    expect(response.statusCode).toBe(200)
    return response.body.data
  }

  it('table CREATE with url, body and a lean user, found by the search and by the id', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Pedidos Log')
    let entry: AuditEntry | undefined
    await vi.waitFor(async () => {
      const found = await search(cookies, {
        objects: 'TABLE',
        actions: 'CREATE',
        search: table.slug,
      })
      entry = found.find((log) => log.content?.body?.name === 'Pedidos Log')
      expect(entry).toBeDefined()
    })

    const shown = await supertest(kernel.server)
      .get(`/logs/${String(entry?._id)}`)
      .set('Cookie', cookies)

    expect(entry).toMatchObject({
      action: 'CREATE',
      object: 'TABLE',
      url: '/tables',
    })
    expect(Object.keys(entry?.user ?? {}).sort()).toEqual([
      '_id',
      'email',
      'name',
    ])
    expect(shown.body.user._id).toBe(user._id)
  })

  it('row UPDATE with creator, updater and the object dates', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Log Row')
    const id = await addRow(cookies, table.slug, { nome: 'um' })

    await supertest(kernel.server)
      .put(`/tables/${table.slug}/rows/${id}`)
      .set('Cookie', cookies)
      .send({ nome: 'dois' })
      .expect(200)

    await vi.waitFor(async () => {
      const [entry] = await search(cookies, {
        objects: 'ROW',
        actions: 'UPDATE',
        search: id,
      })
      expect(entry?.creator?._id).toBe(user._id)
      expect(entry?.updater?._id).toBe(user._id)
      expect(entry?.objectCreatedAt).toBeTruthy()
      expect(entry?.objectUpdatedAt).toBeTruthy()
    })
  })

  it('authentication is not audited and the write that failed does not become an entry', async () => {
    const { cookies } = await createAuthenticatedUser()
    const ghost = '507f1f77bcf86cd799439abc'

    const missing = await supertest(kernel.server)
      .patch(`/menu/${ghost}`)
      .set('Cookie', cookies)
      .send({ name: 'fantasma' })
    await new Promise((resolve) => setTimeout(resolve, 500))
    const auth = await search(cookies, { search: '/authentication' })
    const failed = await search(cookies, { search: ghost })

    expect(missing.statusCode).toBe(404)
    expect(
      auth.filter((log) => String(log.url).startsWith('/authentication')),
    ).toEqual([])
    expect(failed).toEqual([])
  })
})

/**
 * The object and the redaction of the audit in the API suite (X-09): a group subfield
 * is GROUP_FIELD; group and table come out with the object id; the methods
 * code and the row value come out redacted; the environment edit is also
 * audited.
 */
describe('E2E Logger Hook objects and redaction', () => {
  beforeEach(async () => {
    await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.loggers.collection().deleteMany({}),
    )
    await resetTableSuite({ dynamic: true })
  })

  type Entry = {
    object: string
    action: string
    url: string
    object_id?: string
    content?: { body?: Record<string, unknown> }
  }

  async function entryFor(
    cookies: string[],
    url: string,
    action: string,
  ): Promise<Entry> {
    let found: Entry | undefined
    await vi.waitFor(async () => {
      const response = await supertest(kernel.server)
        .get('/logs/paginated')
        .query({ perPage: 100 })
        .set('Cookie', cookies)
      found = response.body.data.find(
        (entry: Entry) => entry.url === url && entry.action === action,
      )
      expect(found, `${action} ${url}`).toBeDefined()
    })
    return found ?? { object: '', action: '', url: '' }
  }

  it('a group subfield is GROUP_FIELD; methods and row value redacted', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Auditada')
    await supertest(kernel.server)
      .post(`/tables/${table.slug}/fields`)
      .set('Cookie', cookies)
      .send({ name: 'Itens', type: 'FIELD_GROUP', multiple: true })
    await supertest(kernel.server)
      .post(`/tables/${table.slug}/groups/itens/fields`)
      .set('Cookie', cookies)
      .send({ name: 'Sub', type: 'TEXT_SHORT' })
    await supertest(kernel.server)
      .put(`/tables/${table.slug}`)
      .set('Cookie', cookies)
      .send({
        ...MINIMAL_TABLE_PUT,
        name: 'Auditada',
        description: 'auditada',
        methods: {
          beforeSave: { code: 'x' },
          afterSave: { code: null },
          onLoad: { code: null },
        },
      })
    const row = await addRow(cookies, table.slug, { nome: 'auditada' })
    await supertest(kernel.server)
      .put(`/tables/${table.slug}/rows/${row}`)
      .set('Cookie', cookies)
      .send({ nome: 'mudada' })

    const group = await entryFor(
      cookies,
      `/tables/${table.slug}/groups/itens/fields`,
      'CREATE',
    )
    const methods = await entryFor(cookies, `/tables/${table.slug}`, 'UPDATE')
    const value = await entryFor(
      cookies,
      `/tables/${table.slug}/rows/${row}`,
      'UPDATE',
    )

    expect(group.object).toBe('GROUP_FIELD')
    expect(methods.object).toBe('TABLE')
    expect([table.slug, table._id]).toContain(methods.object_id)
    expect(methods.content?.body?.methods).toBe('[redacted]')
    expect(value.object).toBe('ROW')
    expect(value.object_id).toBe(row)
    expect(value.content?.body?.nome).toBe('[redacted]')
  })

  it('the group edit comes out with the id; the environment one is also audited', async () => {
    const { cookies, workspace } = await createAuthenticatedUser()
    const { groupId } = await createAuthenticatedUserInGroup({
      groupSlug: 'grupo-auditado',
      groupName: 'Grupo Auditado',
      permissionSlugs: [],
      email: 'grupo-auditado@lowcodejs.test',
    })
    await supertest(kernel.server)
      .patch(`/user-group/${groupId}`)
      .set('Cookie', cookies)
      .send({ name: 'Grupo Renomeado' })
    await supertest(kernel.server)
      .put(`/workspaces/${workspace._id}`)
      .set('Cookie', cookies)
      .send({ description: 'auditoria' })

    const group = await entryFor(cookies, `/user-group/${groupId}`, 'UPDATE')
    const environment = await entryFor(
      cookies,
      `/workspaces/${workspace._id}`,
      'UPDATE',
    )

    expect([group.object, group.object_id]).toEqual(['USER_GROUP', groupId])
    expect(environment.url).toBe(`/workspaces/${workspace._id}`)
  })
})
