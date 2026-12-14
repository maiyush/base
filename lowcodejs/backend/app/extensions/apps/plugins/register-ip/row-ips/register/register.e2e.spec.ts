import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  addField,
  addRow,
  NOBODY_FIELD_PERMISSIONS,
  provisionTable,
} from '#tests/table-api-fixtures'
import { seedUnreadableRow } from '#tests/table-seed-fixtures'

const BASE = '/plugins/register-ip'
const MISSING_ID = '507f1f77bcf86cd799439011'

/**
 * Record the IP in the API suite (PLG-03): stores in the `ip` field even when hidden
 * in the form; without a live TEXT_SHORT `ip` field, 400; row, table and slug
 * out of place, each with its code; with the plugin disabled, 404 and the
 * row untouched.
 */
describe('E2E Register IP Row', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.extensionWorkspaceStates.collection().deleteMany({}),
    )
    await setExtensionEnabled({
      pkg: 'apps',
      extensionId: 'register-ip',
      tableScope: { mode: 'all', tableIds: [] },
    })
  })

  function register(cookies: string[], path: string): supertest.Test {
    return supertest(kernel.server)
      .post(`${BASE}/${path}`)
      .set('Cookie', cookies)
  }

  function readRow(
    cookies: string[],
    slug: string,
    rowId: string,
  ): supertest.Test {
    return supertest(kernel.server)
      .get(`/tables/${slug}/rows/${rowId}`)
      .set('Cookie', cookies)
  }

  /** Table with the given `ip` field and one row. */
  async function tableWithIp(
    cookies: string[],
    name: string,
    ip: Record<string, unknown> | null,
  ): Promise<{ slug: string; rowId: string; ipFieldId: string }> {
    const table = await provisionTable(cookies, name)
    let ipFieldId = ''
    if (ip) {
      ipFieldId = (await addField(cookies, table.slug, { name: 'Ip', ...ip }))
        ._id
    }
    const rowId = await addRow(cookies, table.slug, { nome: 'L' })
    return { slug: table.slug, rowId, ipFieldId }
  }

  it('stores the client IP even with the field hidden in the form', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { slug, rowId } = await tableWithIp(cookies, 'Com Ip', {
      type: 'TEXT_SHORT',
      permissions: NOBODY_FIELD_PERMISSIONS,
    })

    const response = await register(cookies, `${slug}/${rowId}`)
    const row = await readRow(cookies, slug, rowId)

    expect(response.statusCode).toBe(200)
    expect(response.body.ip).toEqual(expect.any(String))
    expect(row.body.ip).toBe(response.body.ip)
  })

  it('without a live TEXT_SHORT ip field 400; row, table and slug out of place; visitor 401', async () => {
    const { cookies } = await createAuthenticatedUser()
    const withIp = await tableWithIp(cookies, 'Com Ip Neg', {
      type: 'TEXT_SHORT',
    })
    const withoutIp = await tableWithIp(cookies, 'Sem Ip', null)
    const dateIp = await tableWithIp(cookies, 'Ip Data', {
      type: 'DATE',
      format: 'dd/MM/yyyy',
    })
    const trashedIp = await tableWithIp(cookies, 'Ip Lixo', {
      type: 'TEXT_SHORT',
    })
    await supertest(kernel.server)
      .patch(`/tables/${trashedIp.slug}/fields/${trashedIp.ipFieldId}/archive`)
      .set('Cookie', cookies)

    const responses = [
      await register(cookies, `${withoutIp.slug}/${withoutIp.rowId}`),
      await register(cookies, `${dateIp.slug}/${dateIp.rowId}`),
      await register(cookies, `${trashedIp.slug}/${trashedIp.rowId}`),
      await register(cookies, `${withIp.slug}/${MISSING_ID}`),
      await register(cookies, `${withIp.slug}/abc`),
      await register(cookies, `${withIp.slug}/%20`),
      await register(cookies, `nao-existe-ip/${withIp.rowId}`),
      await register(cookies, `%20/${withIp.rowId}`),
      await supertest(kernel.server).post(
        `${BASE}/${withIp.slug}/${withIp.rowId}`,
      ),
    ]

    expect(
      responses.map(
        (response) => `${response.statusCode} ${response.body.code}`,
      ),
    ).toEqual([
      '400 IP_FIELD_NOT_FOUND',
      '400 IP_FIELD_NOT_FOUND',
      '400 IP_FIELD_NOT_FOUND',
      '404 ROW_NOT_FOUND',
      '404 ROW_NOT_FOUND',
      '422 VALIDATION_ERROR',
      '404 TABLE_NOT_FOUND',
      '422 VALIDATION_ERROR',
      '401 AUTHENTICATION_REQUIRED',
    ])
  })

  it('answers 404 ROW_NOT_FOUND to a member with UPDATE_ROW who cannot read the row', async () => {
    // `_standards/backend.md` §4.6: answered as a missing row, before OWN_ROW_ONLY
    // or the guard 403 could confirm it exists.
    const { owner, outsider, rowId } = await seedUnreadableRow([
      TABLE_PERMISSION.UPDATE_ROW,
    ])
    await addField(owner, 'canais', { name: 'Ip', type: 'TEXT_SHORT' })

    const response = await register(outsider, `canais/${rowId}`)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })

  it('table in the trash 404 TABLE_NOT_FOUND', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { slug, rowId } = await tableWithIp(cookies, 'Ip Lixeira', {
      type: 'TEXT_SHORT',
    })
    await supertest(kernel.server)
      .patch(`/tables/${slug}/archive`)
      .set('Cookie', cookies)

    const response = await register(cookies, `${slug}/${rowId}`)

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '404 TABLE_NOT_FOUND',
    )
  })

  it('plugin disabled: 404 and the row stays without IP', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { slug, rowId } = await tableWithIp(cookies, 'Ip Off', {
      type: 'TEXT_SHORT',
    })
    await setExtensionEnabled({
      pkg: 'apps',
      extensionId: 'register-ip',
      enabled: false,
    })

    const response = await register(cookies, `${slug}/${rowId}`)
    const row = await readRow(cookies, slug, rowId)

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '404 EXTENSION_NOT_ACTIVE',
    )
    expect(row.body.ip ?? null).toBeNull()
  })
})
