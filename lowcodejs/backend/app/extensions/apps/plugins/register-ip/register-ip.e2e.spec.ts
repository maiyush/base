import {
  TABLE_PERMISSION,
  TABLE_PROFILE,
  FIELD_NATIVE_LIST,
} from '@lowcodejs/shared'
import type { Table, TablePermissions } from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { cleanDynamicCollections } from '#tests/database-fixtures'
import {
  bindDisabledRowGuard,
  setExtensionEnabled,
} from '#tests/extension-seed-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import {
  fieldPayload,
  publicPermissions,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'

const FORGED = '8.8.8.8'

/**
 * The controller read `x-forwarded-for` **unconditionally**, and the kernel declared
 * no trusted proxy at all. `curl -H 'X-Forwarded-For: 8.8.8.8'`
 * stored whatever IP the attacker wanted — in the field that exists precisely as
 * proof of origin.
 *
 * The suite runs without `TRUSTED_PROXIES`, which is the default: no proxy is trusted, and
 * the header has no effect at all on `request.ip`.
 */
describe('E2E Register IP Plugin', () => {
  beforeEach(async () => {
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
    await cleanDynamicCollections()
    // Scoped: outside a request `deleteMany` throws without a maintenance plane.
    await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.extensionWorkspaceStates.collection().deleteMany({}),
    )
    // The plugin lives in the `apps` package, which is born disabled; without this the route
    // answers 404 through `ExtensionActiveMiddleware` and the spec would pass for the
    // wrong reason. The state is the installation plane's, which is where the request
    // lands without the `x-workspace` header.
    await setExtensionEnabled({
      pkg: 'apps',
      extensionId: 'register-ip',
      tableScope: { mode: 'all', tableIds: [] },
    })
  })

  async function readTable(tableId: string): Promise<Table> {
    return orFail(stores.tables.read({ _id: tableId }))
  }

  async function seedRow(
    owner: string,
    permissions?: TablePermissions,
  ): Promise<{ rowId: string; tableId: string }> {
    const { table } = await seedTable({
      owner,
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({ name: 'IP', slug: 'ip' }),
      ],
      ...(permissions && { permissions }),
    })

    const _id = new ObjectId()
    await (
      await rowCollection(table)
    ).insertOne({
      _id: _id.toString(),
      nome: 'visita',
      ip: null,
    })

    return { rowId: _id.toString(), tableId: table._id.toString() }
  }

  it('does not store the IP the header sends', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { rowId, tableId } = await seedRow(user._id)

    const response = await supertest(kernel.server)
      .post(`/plugins/register-ip/products/${rowId}`)
      .set('Cookie', cookies)
      .set('X-Forwarded-For', FORGED)

    expect(response.statusCode).toBe(200)
    expect(response.body.ip).not.toBe(FORGED)

    const stored = await (
      await rowCollection(await readTable(tableId))
    ).findOne({
      _id: rowId,
    })

    expect(stored?.ip).not.toBe(FORGED)
    expect(stored?.ip).toBe(response.body.ip)
  })

  // Audit 2026-10-26: ExtensionActive only saw the plugin on; a table outside
  // its scope stored the IP all the same.
  it('a table outside the plugin scope does not store', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { rowId, tableId } = await seedRow(user._id)
    await setExtensionEnabled({
      pkg: 'apps',
      extensionId: 'register-ip',
      tableScope: { mode: 'specific', tableIds: ['507f1f77bcf86cd799439011'] },
    })

    const response = await supertest(kernel.server)
      .post(`/plugins/register-ip/products/${rowId}`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('EXTENSION_NOT_IN_TABLE_SCOPE')
    const stored = await (
      await rowCollection(await readTable(tableId))
    ).findOne({ _id: rowId })
    expect(stored?.ip ?? null).toBeNull()
  })

  it('the first of the forged chain does not pass either', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { rowId } = await seedRow(user._id)

    const response = await supertest(kernel.server)
      .post(`/plugins/register-ip/products/${rowId}`)
      .set('Cookie', cookies)
      .set('X-Forwarded-For', `${FORGED}, 1.1.1.1`)

    expect(response.statusCode).toBe(200)
    expect(response.body.ip).not.toBe(FORGED)
    expect(response.body.ip).not.toBe('1.1.1.1')
  })

  it('does not store when the row guard denies the write', async () => {
    const { user: owner } = await createAuthenticatedUser()

    const { rowId, tableId } = await seedRow(
      owner._id,
      publicPermissions(TABLE_PERMISSION.UPDATE_ROW),
    )

    await bindDisabledRowGuard(tableId)

    // A regular account: MASTER bypasses the guard through `isPrivileged`, and the spec would be
    // measuring the bypass.
    const visitante = await createAuthenticatedUserInGroup({
      groupSlug: 'visitante-ip',
      groupName: 'Visitante',
      permissionSlugs: ['UPDATE_ROW'],
      email: 'visitante-ip@lowcodejs.test',
    })

    const response = await supertest(kernel.server)
      .post(`/plugins/register-ip/products/${rowId}`)
      .set('Cookie', visitante.cookies)

    // The guard that denies the write also hides the row: the answer is the one of
    // a missing row (backend.md §4.6), never a confirmation that it exists.
    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')

    const stored = await (
      await rowCollection(await readTable(tableId))
    ).findOne({
      _id: rowId,
    })

    // Nothing stored: Mongo returns the null key and Postgres omits it.
    expect(stored?.ip ?? null).toBeNull()
  })

  it('a CONTRIBUTOR member only records the IP on a row they created (OWN_ROW_ONLY)', async () => {
    const { user: owner } = await createAuthenticatedUser()
    const contributor = await createAuthenticatedUserInGroup({
      groupSlug: 'registered',
      groupName: 'Registered',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.CREATE_ROW,
        TABLE_PERMISSION.UPDATE_ROW,
      ],
      email: 'contributor-ip@lowcodejs.test',
    })

    // Native fields carry `creator`, which is what the own-row rule reads.
    const { table } = await seedTable({
      owner: owner._id,
      members: [
        { user: contributor.user._id, profile: TABLE_PROFILE.CONTRIBUTOR },
      ],
      fields: [
        ...FIELD_NATIVE_LIST,
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({ name: 'IP', slug: 'ip' }),
      ],
    })

    const ownerRowId = new ObjectId()
    const ownRowId = new ObjectId()
    await (
      await rowCollection(table)
    ).insertMany([
      {
        _id: ownerRowId.toString(),
        nome: 'do dono',
        ip: '10.0.0.1',
        creator: String(owner._id),
      },
      {
        _id: ownRowId.toString(),
        nome: 'do contributor',
        ip: null,
        creator: String(contributor.user._id),
      },
    ])

    const denied = await supertest(kernel.server)
      .post(`/plugins/register-ip/products/${ownerRowId.toString()}`)
      .set('Cookie', contributor.cookies)

    expect(denied.statusCode).toBe(403)
    expect(denied.body.code).toBe('OWN_ROW_ONLY')

    const stored = await (
      await rowCollection(await readTable(table._id.toString()))
    ).findOne({ _id: ownerRowId.toString() })
    expect(stored?.ip).toBe('10.0.0.1')

    const allowed = await supertest(kernel.server)
      .post(`/plugins/register-ip/products/${ownRowId.toString()}`)
      .set('Cookie', contributor.cookies)

    expect(allowed.statusCode).toBe(200)
  })
})
