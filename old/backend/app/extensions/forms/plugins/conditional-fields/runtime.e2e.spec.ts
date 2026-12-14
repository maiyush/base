import { TABLE_PERMISSION, FieldPresets } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  fieldPayload,
  publicPermissions,
  seedTable,
} from '#tests/table-seed-fixtures'

import ConditionalFieldsConfigMongoRepository from './repositories/conditional-fields-config/conditional-fields-config.mongo.repository'
import type { ConditionalFieldsConfigRepository } from './repositories/conditional-fields-config/conditional-fields-config.repository'

const URL = '/plugins/conditional-fields/tables/formulario/runtime'

/**
 * The runtime route has `AuthenticationMiddleware.hook({ optional: true })`: on a
 * table with a public `CREATE_ROW`, the reader is an **anonymous visitor**. And it
 * returned the whole config — id and slug of every field cited in the rules,
 * including those the rule itself exists to hide.
 */
describe('E2E Conditional Fields Runtime', () => {
  const configService = getInstanceByToken<ConditionalFieldsConfigRepository>(
    ConditionalFieldsConfigMongoRepository,
  )

  beforeEach(async () => {
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
    await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
      await stores.conditionalFieldsConfigs.collection().deleteMany({})
      await stores.extensionWorkspaceStates.collection().deleteMany({})
    })
    await setExtensionEnabled({
      pkg: 'forms',
      extensionId: 'conditional-fields',
    })
  })

  /**
   * A public form with a visible field and a hidden one, and two rules: one
   * that **starts** from the hidden field, another that only cites it among the targets.
   */
  async function seedForm(owner: string): Promise<{
    visivelId: string
    secretoId: string
  }> {
    const { table, fields } = await seedTable({
      owner,
      slug: 'formulario',
      name: 'Formulário',
      permissions: publicPermissions(TABLE_PERMISSION.CREATE_ROW),
      fields: [
        fieldPayload({ name: 'Visível', slug: 'visivel' }),
        fieldPayload({
          name: 'Secreto',
          slug: 'secreto-interno',
          permissions: FieldPresets.permissions(false, false, false),
        }),
      ],
    })

    const visivelId = itemAt(fields, 0)._id.toString()
    const secretoId = itemAt(fields, 1)._id.toString()

    await TenantScope.runInInstallationScope(() =>
      configService.save({
        tableId: table._id.toString(),
        tableSlug: 'formulario',
        rules: [
          {
            id: 'regra-visivel',
            sourceFieldId: visivelId,
            sourceFieldSlug: 'visivel',
            sourceValue: 'sim',
            showFieldIds: [secretoId],
            hideFieldIds: [],
          },
          {
            id: 'regra-secreta',
            sourceFieldId: secretoId,
            sourceFieldSlug: 'secreto-interno',
            sourceValue: 'sim',
            showFieldIds: [visivelId],
            hideFieldIds: [],
          },
        ],
      }),
    )

    return { visivelId, secretoId }
  }

  it('an anonymous visitor does not get the hidden field in any rule', async () => {
    const { user } = await createAuthenticatedUser()
    const { visivelId, secretoId } = await seedForm(user._id)

    const response = await supertest(kernel.server).get(URL)

    expect(response.statusCode).toBe(200)

    const body = JSON.stringify(response.body)
    expect(body).not.toContain(secretoId)
    expect(body).not.toContain('secreto-interno')

    // The rule that starts from the hidden field disappears whole; the other stays, without the
    // hidden target.
    expect(response.body.rules).toHaveLength(1)
    expect(response.body.rules[0].id).toBe('regra-visivel')
    expect(response.body.rules[0].showFieldIds).toEqual([])
    expect(response.body.rules[0].sourceFieldId).toBe(visivelId)
  })

  it('the table owner gets the rules of the field hidden from the others', async () => {
    // An owner without privilege: MASTER sees everything anyway and would prove nothing.
    const { cookies, user } = await createAuthenticatedUserInGroup({
      groupSlug: 'registered',
      groupName: 'Registrado',
      permissionSlugs: [],
    })
    const { secretoId } = await seedForm(user._id)

    const response = await supertest(kernel.server)
      .get(URL)
      .set('Cookie', cookies)

    // `owner` arrives hydrated: comparing `toString()` with the id never matched and the
    // owner saw the runtime as a stranger.
    expect(response.statusCode).toBe(200)
    expect(response.body.rules).toHaveLength(2)
    expect(JSON.stringify(response.body)).toContain(secretoId)
  })

  /**
   * The same public form, but the hidden field lives **inside a
   * group**. `update-config` always accepted a group subfield as origin and
   * as target, and the runtime projection only looked at `table.fields`.
   */
  async function seedFormWithGroup(owner: string): Promise<{
    visivelId: string
    subSecretoId: string
  }> {
    const { table, fields } = await seedTable({
      owner,
      slug: 'formulario',
      name: 'Formulário',
      permissions: publicPermissions(TABLE_PERMISSION.CREATE_ROW),
      fields: [fieldPayload({ name: 'Visível', slug: 'visivel' })],
    })

    const subSecreto = await stores.fields.create(
      fieldPayload({
        name: 'Sub secreto',
        slug: 'sub-secreto-interno',
        permissions: FieldPresets.permissions(false, false, false),
      }),
    )

    const visivelId = itemAt(fields, 0)._id.toString()
    const subSecretoId = subSecreto._id.toString()

    await stores.tables.collection().updateOne(
      { _id: table._id },
      {
        $set: {
          groups: [
            {
              slug: 'dados-internos',
              name: 'Dados internos',
              fields: [subSecretoId],
              _schema: {},
            },
          ],
        },
      },
    )

    await TenantScope.runInInstallationScope(() =>
      configService.save({
        tableId: table._id.toString(),
        tableSlug: 'formulario',
        rules: [
          {
            id: 'regra-visivel',
            sourceFieldId: visivelId,
            sourceFieldSlug: 'visivel',
            sourceValue: 'sim',
            showFieldIds: [subSecretoId],
            hideFieldIds: [],
          },
          {
            id: 'regra-do-subcampo',
            sourceFieldId: subSecretoId,
            sourceFieldSlug: 'sub-secreto-interno',
            sourceValue: 'sim',
            showFieldIds: [visivelId],
            hideFieldIds: [],
          },
        ],
      }),
    )

    return { visivelId, subSecretoId }
  }

  it('a hidden group subfield does not come back visible in the projection', async () => {
    const { user } = await createAuthenticatedUser()
    const { visivelId, subSecretoId } = await seedFormWithGroup(user._id)

    const response = await supertest(kernel.server).get(URL)

    expect(response.statusCode).toBe(200)

    const body = JSON.stringify(response.body)
    expect(body).not.toContain(subSecretoId)
    expect(body).not.toContain('sub-secreto-interno')

    expect(response.body.rules).toHaveLength(1)
    expect(response.body.rules[0].id).toBe('regra-visivel')
    expect(response.body.rules[0].sourceFieldId).toBe(visivelId)
    expect(response.body.rules[0].showFieldIds).toEqual([])
  })

  it('the edit route keeps returning the whole config', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { secretoId } = await seedForm(user._id)

    const response = await supertest(kernel.server)
      .get('/plugins/conditional-fields/tables/formulario/config')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body.rules).toHaveLength(2)
    expect(JSON.stringify(response.body)).toContain(secretoId)
  })
})
