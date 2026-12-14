import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  ROW_GUARD_MANIFEST,
  seedRowAccessPlugin,
} from '#tests/extension-seed-fixtures'
import { stores } from '#tests/stores-fixtures'
import { addRow } from '#tests/table-api-fixtures'
import {
  fieldPayload,
  publicPermissions,
  seedTable,
} from '#tests/table-seed-fixtures'

/**
 * The row guard configured in bulk, end to end through the API (PLG-04 of the
 * API suite): the empty batch binds the table, creates `visibility` and fills
 * the rows; without a matrix, each one sees only what they created; the per-group matrix
 * decides who sees each value; the value the actor does not see is refused on write; the
 * date window hides the old ones; and incoherent settings are skipped.
 */
describe('E2E row-access > matrix configured in bulk', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.extensionWorkspaceStates.collection().deleteMany({}),
    )
    await stores.extensions
      .collection()
      .deleteMany({ extensionId: 'row-access' })
  })

  afterAll(async () => {
    await stores.extensions
      .collection()
      .deleteMany({ extensionId: 'row-access' })
  })

  type Setup = {
    cookies: string[]
    slug: string
    tableId: string
    bulk: (settings: object) => supertest.Test
    ids: (cookies: string[]) => Promise<string[]>
  }

  /** Public table (view, create and edit) bound by the empty batch. */
  async function setup(): Promise<Setup> {
    const { cookies, user } = await createAuthenticatedUser()
    const extension = await seedRowAccessPlugin(ROW_GUARD_MANIFEST)
    const { table } = await seedTable({
      owner: user._id,
      slug: 'sigilosa',
      name: 'Sigilosa',
      permissions: publicPermissions(
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_FIELD,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.CREATE_ROW,
        TABLE_PERMISSION.UPDATE_ROW,
      ),
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })
    const tableId = table._id.toString()
    return {
      cookies,
      slug: 'sigilosa',
      tableId,
      bulk: (settings) =>
        supertest(kernel.server)
          .patch(`/extensions/${extension._id}/bulk-table-settings`)
          .set('Cookie', cookies)
          .send({ tableSettings: { [tableId]: settings } }),
      ids: async (who): Promise<string[]> => {
        const response = await supertest(kernel.server)
          .get('/tables/sigilosa/rows/paginated')
          .set('Cookie', who)
        return (response.body.data ?? [])
          .map((row: { _id: string }) => row._id)
          .sort()
      },
    }
  }

  function member(
    slug: string,
  ): ReturnType<typeof createAuthenticatedUserInGroup> {
    return createAuthenticatedUserInGroup({
      groupSlug: slug,
      groupName: slug,
      permissionSlugs: [],
      email: `${slug}@lowcodejs.test`,
    })
  }

  it('the empty batch binds and fills; without a matrix each one sees what they created; visitor nothing', async () => {
    const ctx = await setup()
    const custom = await member('ra-custom')
    const other = await member('ra-outro')
    const m1 = await addRow(ctx.cookies, ctx.slug, { nome: 'M1' })
    const m2 = await addRow(ctx.cookies, ctx.slug, { nome: 'M2' })
    const c1 = await addRow(custom.cookies, ctx.slug, { nome: 'C1' })

    const bound = await ctx.bulk({})
    const owner = await supertest(kernel.server)
      .get(`/tables/${ctx.slug}/rows/paginated`)
      .set('Cookie', ctx.cookies)
    const read = await supertest(kernel.server)
      .get(`/tables/${ctx.slug}/rows/${m1}`)
      .set('Cookie', custom.cookies)
    const write = await supertest(kernel.server)
      .put(`/tables/${ctx.slug}/rows/${m1}`)
      .set('Cookie', custom.cookies)
      .send({ nome: 'x' })
    const anonymous = await supertest(kernel.server).get(
      `/tables/${ctx.slug}/rows/paginated`,
    )

    expect(bound.body).toEqual({ applied: 1, skipped: 0, errors: [] })
    expect(
      owner.body.data.map((row: { visibility: unknown }) => row.visibility),
    ).toEqual([['PUBLIC'], ['PUBLIC'], ['PUBLIC']])
    expect(await ctx.ids(ctx.cookies)).toEqual([m1, m2, c1].sort())
    expect(await ctx.ids(custom.cookies)).toEqual([c1])
    expect(await ctx.ids(other.cookies)).toEqual([])
    expect(`${read.statusCode} ${read.body.code}`).toBe('404 ROW_NOT_FOUND')
    // Who cannot read the row gets the answer of a missing one on write too
    // (`backend.md` §4.6, TM-155).
    expect(`${write.statusCode} ${write.body.code}`).toBe('404 ROW_NOT_FOUND')
    expect(anonymous.body.data ?? []).toEqual([])
  })

  it('the matrix decides who sees each value; the value the actor does not see is refused; without a value, the default', async () => {
    const ctx = await setup()
    const reader = await member('ra-publico')
    const secret = await member('ra-restrito')
    const settings = {
      visibility: {
        enabled: true,
        fieldSlug: 'visibility',
        values: ['PUBLIC', 'RESTRICTED'],
        groupMatrix: {
          PUBLIC: [reader.groupId],
          RESTRICTED: [secret.groupId],
        },
        defaultValue: 'PUBLIC',
      },
      creatorBypass: { enabled: true },
      dateWindow: { mode: 'off' },
    }

    const applied = await ctx.bulk(settings)
    const pub = await addRow(ctx.cookies, ctx.slug, {
      nome: 'Pub',
      visibility: ['PUBLIC'],
    })
    const res = await addRow(ctx.cookies, ctx.slug, {
      nome: 'Res',
      visibility: ['RESTRICTED'],
    })
    const refused = await supertest(kernel.server)
      .post(`/tables/${ctx.slug}/rows`)
      .set('Cookie', reader.cookies)
      .send({ nome: 'Do leitor', visibility: ['RESTRICTED'] })
    const defaulted = await addRow(reader.cookies, ctx.slug, { nome: 'Sem' })
    const stored = await supertest(kernel.server)
      .get(`/tables/${ctx.slug}/rows/${defaulted}`)
      .set('Cookie', ctx.cookies)

    expect(applied.body.applied).toBe(1)
    expect(await ctx.ids(reader.cookies)).toEqual([pub, defaulted].sort())
    expect(await ctx.ids(secret.cookies)).toEqual([res])
    expect(`${refused.statusCode} ${refused.body.code}`).toBe(
      '403 ROW_WRITE_RESTRICTED',
    )
    expect(stored.body.visibility).toEqual(['PUBLIC'])
  })

  it('a fixed window in the past leaves only the creator rows; slidingDays 0 and inconsistent settings are skipped', async () => {
    const ctx = await setup()
    const custom = await member('ra-janela')
    await addRow(ctx.cookies, ctx.slug, { nome: 'M1' })
    const c1 = await addRow(custom.cookies, ctx.slug, { nome: 'C1' })
    const visibility = (values: string[]): object => ({
      enabled: true,
      fieldSlug: 'visibility',
      values,
      groupMatrix: Object.fromEntries(values.map((value) => [value, []])),
      defaultValue: values[0],
    })
    const full = (fieldSlug: string): object => ({
      visibility: { ...visibility(['PUBLIC', 'RESTRICTED']), enabled: false },
      fieldVisibility: { enabled: true, fieldSlug },
      creatorBypass: { enabled: true },
      dateWindow: { mode: 'off' },
    })
    await ctx.bulk({})

    const base = {
      visibility: visibility(['PUBLIC', 'RESTRICTED']),
      creatorBypass: { enabled: true },
    }
    const zero = await ctx.bulk({
      ...base,
      dateWindow: { mode: 'createdAt-sliding', slidingDays: 0 },
    })
    const fixed = await ctx.bulk({
      ...base,
      dateWindow: {
        mode: 'createdAt-fixed',
        fixedFrom: null,
        fixedTo: '2000-01-01T00:00:00.000Z',
      },
    })
    const single = await ctx.bulk({ visibility: visibility(['UNICO']) })
    const lower = await ctx.bulk({ visibility: visibility(['a', 'b']) })
    const notGroup = await ctx.bulk(full('nome'))
    const missing = await ctx.bulk(full('nao-existe'))

    expect(zero.body.skipped).toBe(1)
    expect(fixed.body.applied, JSON.stringify(fixed.body.errors)).toBe(1)
    expect(await ctx.ids(custom.cookies)).toEqual([c1])
    for (const response of [single, lower, notGroup, missing]) {
      expect(response.body.skipped).toBe(1)
      expect(response.body.errors).toHaveLength(1)
    }
  })
})
