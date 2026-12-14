import {
  FIELD_FORMAT,
  FIELD_TYPE,
  TABLE_PERMISSION,
  TABLE_STYLE,
  FieldPresets,
} from '@lowcodejs/shared'
import type { FieldConfigurationRelationship } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { FieldFactory } from '#database/factories/field.factory'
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
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import type { SeedFieldPayload } from '#tests/table-seed-fixtures'
import {
  fieldPayload,
  grantGroup,
  publicPermissions,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'

import CascadeDropdownQueryService from './cascade-dropdown-query.service'
import CascadeDropdownConfigMongoRepository from './repositories/cascade-dropdown-config/cascade-dropdown-config.mongo.repository'
import type { CascadeDropdownConfigRepository } from './repositories/cascade-dropdown-config/cascade-dropdown-config.repository'

/**
 * `child-options` returned the **whole row** of the source table.
 *
 * Without a row guard, whoever could only see 3 rows paged and extracted the whole
 * table. Without field projection, every field hidden by the binding came along —
 * through the path of a form dropdown, which nobody looks at as a row
 * read. It is a row read, and both of its guards hold here.
 */
describe('E2E Cascade Dropdown Child Options', () => {
  const configService = getInstanceByToken<CascadeDropdownConfigRepository>(
    CascadeDropdownConfigMongoRepository,
  )

  const ESTADO_ID = new ObjectId()
  const BCRYPT_HASH =
    '$2b$10$abcdefghijklmnopqrstuuJ0Xw1sV7yYQe7m1tG8oQb8u6m3sY6pG'

  beforeEach(async () => {
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
    await cleanDynamicCollections()
    await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
      await stores.cascadeDropdownConfigs.collection().deleteMany({})
      await stores.extensionWorkspaceStates.collection().deleteMany({})
    })
    await setExtensionEnabled({ extensionId: 'cascade-dropdown' })
  })

  /**
   * Three tables, which is the minimum `findUsableConfig` accepts: the source
   * (`cidades`), the target (`clientes`) and the table parent and child share
   * (`estados`). Config stored by the service, as in the isolation spec —
   * building it through the endpoints would hide what this spec measures.
   */
  async function seedCascade(
    owner: string,
    options: {
      childHidden?: boolean
      passwordField?: boolean
      /** Source as a FORUM with `membros`: every channel is private. */
      forum?: boolean
      /** The related table's display field (`estados.nome`) is a PASSWORD. */
      passwordLabel?: boolean
    } = {},
  ): Promise<{
    targetFieldId: string
    sourceTableId: string
  }> {
    let childPermissions = FieldPresets.permissions(true, true, true)
    if (options.childHidden) {
      childPermissions = FieldPresets.permissions(false, false, false)
    }
    // Appended after the child field, so `itemAt(cidadeFields, 2)` still
    // points at it.
    const passwordFields: SeedFieldPayload[] = []
    if (options.passwordField) {
      passwordFields.push(
        fieldPayload({
          name: 'Senha',
          slug: 'senha',
          format: FIELD_FORMAT.PASSWORD,
        }),
      )
    }

    const forumFields: SeedFieldPayload[] = []
    let style: typeof TABLE_STYLE.FORUM | undefined
    if (options.forum) {
      style = TABLE_STYLE.FORUM
      forumFields.push(
        fieldPayload({ name: 'Mensagens', slug: 'mensagens' }),
        fieldPayload({
          name: 'Membros',
          slug: 'membros',
          type: FIELD_TYPE.USER,
          multiple: true,
        }),
      )
    }

    let labelFormat: typeof FIELD_FORMAT.PASSWORD | null = null
    let stateName = 'Pará'
    if (options.passwordLabel) {
      labelFormat = FIELD_FORMAT.PASSWORD
      stateName = BCRYPT_HASH
    }
    const { table: estados } = await seedTable({
      owner,
      slug: 'estados',
      name: 'Estados',
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome', format: labelFormat }),
      ],
    })

    const relationshipTo = (
      slug: string,
      tableId: string,
    ): FieldConfigurationRelationship => ({
      table: { _id: tableId, slug },
      field: { _id: new ObjectId().toString(), slug: 'nome' },
      order: 'asc' as const,
    })

    const { table: cidades, fields: cidadeFields } = await seedTable({
      owner,
      slug: 'cidades',
      name: 'Cidades',
      // The route resolves the `:slug` table, which is the **source**: it is here that
      // `VIEW_ROW` needs to allow the spec's regular account.
      permissions: publicPermissions(TABLE_PERMISSION.VIEW_ROW),
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({
          name: 'Segredo',
          slug: 'segredo',
          // Invisible in the list, which is the context the dropdown projects.
          permissions: FieldPresets.permissions(false, false, false),
        }),
        fieldPayload({
          name: 'Estado da cidade',
          slug: 'estado-da-cidade',
          type: FIELD_TYPE.RELATIONSHIP,
          relationship: relationshipTo('estados', estados._id.toString()),
          permissions: childPermissions,
        }),
        ...passwordFields,
        ...forumFields,
      ],
      ...(style && { style }),
    })

    const { fields: clienteFields } = await seedTable({
      owner,
      slug: 'clientes',
      name: 'Clientes',
      fields: [
        fieldPayload({
          name: 'Cidade',
          slug: 'cidade',
          type: FIELD_TYPE.RELATIONSHIP,
          relationship: relationshipTo('cidades', cidades._id.toString()),
        }),
        fieldPayload({
          name: 'Estado',
          slug: 'estado',
          type: FIELD_TYPE.RELATIONSHIP,
          relationship: relationshipTo('estados', estados._id.toString()),
        }),
      ],
    })

    const targetFieldId = itemAt(clienteFields, 0)._id.toString()
    const childFieldId = itemAt(cidadeFields, 2)._id.toString()
    const parentFieldId = itemAt(clienteFields, 1)._id.toString()

    await TenantScope.runInInstallationScope(() =>
      configService.save({
        targetTableSlug: 'clientes',
        targetFieldId,
        targetFieldSlug: 'cidade',
        sourceTableId: cidades._id.toString(),
        sourceTableSlug: 'cidades',
        parentFieldId,
        parentFieldSlug: 'estado',
        childFieldId,
        childFieldSlug: 'estado-da-cidade',
        enabled: true,
        parentWidth: 30,
        childWidth: 70,
        filters: [],
      }),
    )

    // The state row: the label parent-options reads from the related one.
    // `estados` is born RESTRICTED -- the regular account does not see it.
    await (
      await rowCollection(estados)
    ).insertOne({ _id: ESTADO_ID.toString(), nome: stateName })

    await (
      await rowCollection(cidades)
    ).insertMany([
      {
        nome: 'Belém',
        segredo: 'nao-pode-sair',
        senha: BCRYPT_HASH,
        'estado-da-cidade': [ESTADO_ID.toString()],
      },
      {
        nome: 'Ananindeua',
        segredo: 'nao-pode-sair',
        'estado-da-cidade': [ESTADO_ID.toString()],
      },
    ])

    return { targetFieldId, sourceTableId: cidades._id.toString() }
  }

  function url(targetFieldId: string): string {
    return (
      `/plugins/cascade-dropdown/source/cidades/target/clientes/fields/${targetFieldId}` +
      `/child-options?parentValue=${ESTADO_ID.toString()}&page=1&perPage=10`
    )
  }

  function parentUrl(targetFieldId: string): string {
    return (
      `/plugins/cascade-dropdown/source/cidades/target/clientes/fields/${targetFieldId}` +
      `/parent-options`
    )
  }

  async function commonAccount(): Promise<string[]> {
    const account = await createAuthenticatedUserInGroup({
      groupSlug: 'cascade-comum',
      groupName: 'Comum',
      permissionSlugs: ['VIEW_ROW', 'VIEW_FIELD'],
      email: 'cascade-comum@lowcodejs.test',
    })

    return account.cookies
  }

  it('does not return a hidden field of the source table', async () => {
    const { user } = await createAuthenticatedUser()
    const { targetFieldId } = await seedCascade(user._id)
    const cookies = await commonAccount()

    const response = await supertest(kernel.server)
      .get(url(targetFieldId))
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body.data.length).toBeGreaterThan(0)
    expect(JSON.stringify(response.body)).not.toContain('nao-pode-sair')
    expect(response.body.data[0].segredo).toBeUndefined()
    expect(response.body.data[0].nome).toBeDefined()
  })

  it('respects the row guard of the source table', async () => {
    const { user } = await createAuthenticatedUser()
    const { targetFieldId, sourceTableId } = await seedCascade(user._id)
    await bindDisabledRowGuard(sourceTableId)
    const cookies = await commonAccount()

    const response = await supertest(kernel.server)
      .get(url(targetFieldId))
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body.data).toHaveLength(0)
  })

  it('parent-options returns the values of the source child field', async () => {
    const { user, cookies } = await createAuthenticatedUser()
    const { targetFieldId } = await seedCascade(user._id)

    const response = await supertest(kernel.server)
      .get(parentUrl(targetFieldId))
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body).toEqual([
      { value: ESTADO_ID.toString(), label: 'Pará' },
    ])
  })

  it('parent-options does not read a label of a related table without VIEW_ROW', async () => {
    const { user } = await createAuthenticatedUser()
    const { targetFieldId } = await seedCascade(user._id)
    const cookies = await commonAccount()

    const response = await supertest(kernel.server)
      .get(parentUrl(targetFieldId))
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(JSON.stringify(response.body)).not.toContain('Pará')
    expect(response.body).toEqual([
      { value: ESTADO_ID.toString(), label: ESTADO_ID.toString() },
    ])
  })

  it('parent-options respects the row guard of the source table', async () => {
    const { user } = await createAuthenticatedUser()
    const { targetFieldId, sourceTableId } = await seedCascade(user._id)
    await bindDisabledRowGuard(sourceTableId)
    const cookies = await commonAccount()

    const response = await supertest(kernel.server)
      .get(parentUrl(targetFieldId))
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body).toEqual([])
  })

  it('a hidden child field becomes neither a filter nor an option (oracle)', async () => {
    const { user } = await createAuthenticatedUser()
    const { targetFieldId } = await seedCascade(user._id, {
      childHidden: true,
    })
    const cookies = await commonAccount()

    const child = await supertest(kernel.server)
      .get(url(targetFieldId))
      .set('Cookie', cookies)
    expect(child.statusCode).toBe(200)
    expect(child.body.data).toHaveLength(0)

    const parent = await supertest(kernel.server)
      .get(parentUrl(targetFieldId))
      .set('Cookie', cookies)
    expect(parent.statusCode).toBe(200)
    expect(parent.body).toEqual([])
  })

  it('config refuses filters and values above the cap', async () => {
    const { user, cookies } = await createAuthenticatedUser()
    const { targetFieldId } = await seedCascade(user._id)

    type FilterBody = Record<string, string | null | string[]>
    const filter = (values: string[]): FilterBody => ({
      id: 'f',
      fieldId: 'x',
      fieldSlug: 'nome',
      fieldType: 'TEXT_SHORT',
      operator: 'equals',
      value: null,
      values,
      dateStart: null,
      dateEnd: null,
    })
    const body = (filters: FilterBody[]): object => ({
      sourceTableId: 'x',
      sourceTableSlug: 'cidades',
      parentFieldId: 'x',
      parentFieldSlug: 'estado',
      childFieldId: 'x',
      childFieldSlug: 'estado-da-cidade',
      filters,
    })
    const put = (payload: object): supertest.Test =>
      supertest(kernel.server)
        .put(
          `/plugins/cascade-dropdown/tables/clientes/fields/${targetFieldId}/config`,
        )
        .set('Cookie', cookies)
        .send(payload)

    const manyFilters = await put(
      body(Array.from({ length: 51 }, () => filter([]))),
    )
    expect(manyFilters.statusCode).toBe(422)

    const manyValues = await put(
      body([filter(Array.from({ length: 201 }, (_, i) => String(i)))]),
    )
    expect(manyValues.statusCode).toBe(422)
  })

  it('building the condition does not change the config array', () => {
    const query = getInstanceByToken<CascadeDropdownQueryService>(
      CascadeDropdownQueryService,
    )
    const values = ['a']
    const field = FieldFactory.makeDropdownField([])
    const condition = {
      operator: 'equals' as const,
      value: 'b',
      values,
      dateStart: null,
      dateEnd: null,
    }
    query.buildFieldCondition(field, condition)
    query.buildFieldCondition(field, condition)

    expect(values).toEqual(['a'])
  })

  it('masks PASSWORD values of the source rows instead of returning the bcrypt hash', async () => {
    const { user } = await createAuthenticatedUser()
    const { targetFieldId } = await seedCascade(user._id, {
      passwordField: true,
    })
    const cookies = await commonAccount()

    const response = await supertest(kernel.server)
      .get(url(targetFieldId))
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body.data.length).toBeGreaterThan(0)
    expect(JSON.stringify(response.body)).not.toContain(BCRYPT_HASH)
    const belem = response.body.data.find(
      (row: { nome?: string }) => row.nome === 'Belém',
    )
    expect(belem.senha).toBe('••••••••')
  })

  // The options used only the row-access guards; the private forum
  // channel cut of the core listing was left out.
  it('leaves out private forum channels the caller is not a member of', async () => {
    const { user } = await createAuthenticatedUser()
    const { targetFieldId } = await seedCascade(user._id, { forum: true })
    const cookies = await commonAccount()

    const children = await supertest(kernel.server)
      .get(url(targetFieldId))
      .set('Cookie', cookies)
    expect(children.statusCode).toBe(200)
    expect(children.body.data).toHaveLength(0)

    const parents = await supertest(kernel.server)
      .get(parentUrl(targetFieldId))
      .set('Cookie', cookies)
    expect(parents.statusCode).toBe(200)
    expect(parents.body).toEqual([])
  })

  // A PASSWORD display field on the related table went out as the
  // option label, bcrypt hash and all.
  it('parent-options does not use a PASSWORD display field as the label', async () => {
    const { user, cookies } = await createAuthenticatedUser()
    const { targetFieldId } = await seedCascade(user._id, {
      passwordLabel: true,
    })

    const response = await supertest(kernel.server)
      .get(parentUrl(targetFieldId))
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(JSON.stringify(response.body)).not.toContain(BCRYPT_HASH)
    expect(response.body).toEqual([
      { value: ESTADO_ID.toString(), label: ESTADO_ID.toString() },
    ])
  })

  // A filter on a source field hidden from the caller, saved and
  // re-saved with other values, turned the options into an oracle on it.
  it('config refuses a new filter on a source field hidden from the caller', async () => {
    const { user } = await createAuthenticatedUser()
    const { targetFieldId } = await seedCascade(user._id)
    const { cookies } = await createAuthenticatedUserInGroup({
      groupSlug: 'cascade-config',
      groupName: 'Configura',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.VIEW_FIELD,
        TABLE_PERMISSION.UPDATE_FIELD,
      ],
      email: 'cascade-config@lowcodejs.test',
    })
    const customers = await stores.tables.read({ slug: 'clientes' })
    await grantGroup(String(customers?._id), 'cascade-config', [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.UPDATE_FIELD,
    ])

    const save = (fieldSlug: string): supertest.Test =>
      supertest(kernel.server)
        .put(
          `/plugins/cascade-dropdown/tables/clientes/fields/${targetFieldId}/config`,
        )
        .set('Cookie', cookies)
        .send({
          sourceTableId: 'x',
          sourceTableSlug: 'cidades',
          parentFieldId: 'x',
          parentFieldSlug: 'estado',
          childFieldId: 'x',
          childFieldSlug: 'estado-da-cidade',
          filters: [
            {
              id: 'f',
              fieldId: 'x',
              fieldSlug,
              fieldType: 'TEXT_SHORT',
              operator: 'contains',
              value: 'nao',
              values: [],
              dateStart: null,
              dateEnd: null,
            },
          ],
        })

    const hidden = await save('segredo')
    expect(hidden.statusCode).toBe(403)
    expect(hidden.body.code).toBe('FILTER_FIELD_HIDDEN')

    const visible = await save('nome')
    expect(visible.body.code).not.toBe('FILTER_FIELD_HIDDEN')
  })
})
