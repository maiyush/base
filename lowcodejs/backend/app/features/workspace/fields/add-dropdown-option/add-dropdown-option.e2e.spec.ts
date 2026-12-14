import {
  FIELD_TYPE,
  PERMISSION_TARGET,
  TABLE_PERMISSION,
} from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import { addField, provisionTable } from '#tests/table-api-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

/**
 * The dropdown custom option was created through the PUT of the whole field, which
 * requires UPDATE_FIELD: whoever only fills the record -- for whom the feature
 * exists -- got 403, and the PUT rewrote the field config with the screen's
 * copy.
 */
describe('E2E Field Add Dropdown Option', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  async function setup(allowCustom: boolean): Promise<{
    slug: string
    fieldId: string
    cookies: string[]
  }> {
    const master = await createAuthenticatedUser()
    const writer = await createAuthenticatedUserInGroup({
      groupSlug: 'preenche',
      groupName: 'Preenche',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.CREATE_ROW,
      ],
      email: 'preenche@lowcodejs.test',
    })
    const group = await stores.userGroups
      .collection()
      .findOne({ slug: 'preenche' })
    const binding = {
      kind: PERMISSION_TARGET.GROUP,
      group: String(group?._id),
    }
    const { table, fields } = await seedTable({
      owner: master.user._id,
      slug: 'pedidos-dropdown',
      fields: [
        fieldPayload({
          name: 'Status',
          slug: 'status-pedido',
          type: FIELD_TYPE.DROPDOWN,
          dropdown: [{ id: 'a', label: 'Aberto', color: null }],
          allowCustomDropdownOptions: allowCustom,
        }),
      ],
      permissions: {
        [TABLE_PERMISSION.VIEW_TABLE]: binding,
        [TABLE_PERMISSION.VIEW_ROW]: binding,
        [TABLE_PERMISSION.CREATE_ROW]: binding,
      },
    })
    return {
      slug: table.slug,
      fieldId: String(itemAt(fields, 0)._id),
      cookies: writer.cookies,
    }
  }

  it('whoever creates a record adds the option without UPDATE_FIELD', async () => {
    const { slug, fieldId, cookies } = await setup(true)

    const response = await supertest(kernel.server)
      .post(`/tables/${slug}/fields/${fieldId}/dropdown-option`)
      .set('Cookie', cookies)
      .send({ label: 'Enviado' })

    expect(response.statusCode).toBe(201)
    const labels = response.body.field.dropdown.map(
      (option: { label: string }) => option.label,
    )
    expect(labels).toEqual(['Aberto', 'Enviado'])
  })

  it('a repeated label (case-insensitive) is 409', async () => {
    const { slug, fieldId, cookies } = await setup(true)

    const response = await supertest(kernel.server)
      .post(`/tables/${slug}/fields/${fieldId}/dropdown-option`)
      .set('Cookie', cookies)
      .send({ label: ' aberto ' })

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('DROPDOWN_OPTION_ALREADY_EXISTS')
  })

  it('a field without the custom option turned on refuses', async () => {
    const { slug, fieldId, cookies } = await setup(false)

    const response = await supertest(kernel.server)
      .post(`/tables/${slug}/fields/${fieldId}/dropdown-option`)
      .set('Cookie', cookies)
      .send({ label: 'Enviado' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('CUSTOM_DROPDOWN_OPTIONS_DISABLED')
  })
})

describe('E2E Field Add Dropdown Option refusals', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  async function seedDropdown(
    permissions?: Parameters<typeof seedTable>[0]['permissions'],
  ): Promise<{ cookies: string[]; fieldId: string }> {
    const master = await createAuthenticatedUser()
    const { fields } = await seedTable({
      owner: master.user._id,
      slug: 'pedidos-dropdown',
      fields: [
        fieldPayload({
          name: 'Status',
          slug: 'status-pedido',
          type: FIELD_TYPE.DROPDOWN,
          dropdown: [{ id: 'a', label: 'Aberto', color: null }],
          allowCustomDropdownOptions: true,
        }),
      ],
      ...(permissions && { permissions }),
    })
    return { cookies: master.cookies, fieldId: String(itemAt(fields, 0)._id) }
  }

  async function storedLabels(fieldId: string): Promise<Array<string>> {
    const stored = await stores.fields.collection().findOne({ _id: fieldId })
    return (stored?.dropdown ?? []).map(
      (option: { label: string }) => option.label,
    )
  }

  it('answers 409 for a repeated label and writes nothing', async () => {
    const { cookies, fieldId } = await seedDropdown()

    const response = await supertest(kernel.server)
      .post(`/tables/pedidos-dropdown/fields/${fieldId}/dropdown-option`)
      .set('Cookie', cookies)
      .send({ label: 'Aberto' })

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('DROPDOWN_OPTION_ALREADY_EXISTS')
    expect(await storedLabels(fieldId)).toEqual(['Aberto'])
  })

  it('answers 422 VALIDATION_ERROR for an empty label and writes nothing', async () => {
    const { cookies, fieldId } = await seedDropdown()

    const response = await supertest(kernel.server)
      .post(`/tables/pedidos-dropdown/fields/${fieldId}/dropdown-option`)
      .set('Cookie', cookies)
      .send({ label: '' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('label')
    expect(await storedLabels(fieldId)).toEqual(['Aberto'])
  })

  it('answers 404 FIELD_NOT_FOUND for a field the table does not have', async () => {
    const { cookies } = await seedDropdown()

    const response = await supertest(kernel.server)
      .post(
        '/tables/pedidos-dropdown/fields/507f1f77bcf86cd799439011/dropdown-option',
      )
      .set('Cookie', cookies)
      .send({ label: 'Enviado' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('FIELD_NOT_FOUND')
  })

  it('answers 403 FORBIDDEN to whom only views the table and writes nothing', async () => {
    const viewer = await createTableViewer([])
    const { fieldId } = await seedDropdown(viewer.permissions)

    const response = await supertest(kernel.server)
      .post(`/tables/pedidos-dropdown/fields/${fieldId}/dropdown-option`)
      .set('Cookie', viewer.cookies)
      .send({ label: 'Enviado' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
    expect(await storedLabels(fieldId)).toEqual(['Aberto'])
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .post(
        '/tables/pedidos-dropdown/fields/507f1f77bcf86cd799439011/dropdown-option',
      )
      .send({ label: 'Enviado' })

    expect(response.statusCode).toBe(401)
  })
})

/** Dropdown option cases of the API suite (FLD-06, FLD-05 S-40). */
describe('E2E Field Add Dropdown Option over a provisioned table', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  function addOption(
    cookies: string[],
    slug: string,
    fieldId: string,
    body: Record<string, unknown>,
  ): supertest.Test {
    return supertest(kernel.server)
      .post(`/tables/${slug}/fields/${fieldId}/dropdown-option`)
      .set('Cookie', cookies)
      .send(body)
  }

  it('writes the color; repeated id 409 on the id; text 400; malformed id 422; locked 403', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Dd Custom')
    const color = await addField(cookies, table.slug, {
      name: 'Cor',
      type: 'DROPDOWN',
      allowCustomDropdownOptions: true,
      dropdown: [{ id: 'azul', label: 'Azul' }],
    })
    const text = await addField(cookies, table.slug, {
      name: 'Texto',
      type: 'TEXT_SHORT',
    })
    const locked = await addField(cookies, table.slug, {
      name: 'Travada',
      type: 'DROPDOWN',
      locked: true,
      allowCustomDropdownOptions: true,
      dropdown: [{ id: 'azul', label: 'Azul' }],
    })

    const created = await addOption(cookies, table.slug, color._id, {
      label: 'Roxo',
      color: '#800080',
    })
    const sameId = await addOption(cookies, table.slug, color._id, {
      id: 'azul',
      label: 'Outro',
    })
    const wrongType = await addOption(cookies, table.slug, text._id, {
      label: 'X',
    })
    const malformed = await addOption(cookies, table.slug, 'abc', {
      label: 'X',
    })
    const lockedOption = await addOption(cookies, table.slug, locked._id, {
      label: 'Nova',
    })

    expect(created.statusCode).toBe(201)
    expect(created.body.option).toMatchObject({
      label: 'Roxo',
      color: '#800080',
    })
    expect(
      created.body.field.dropdown.map(
        (option: { label: string }) => option.label,
      ),
    ).toContain('Roxo')
    expect(sameId.statusCode).toBe(409)
    expect(sameId.body.code).toBe('DROPDOWN_OPTION_ALREADY_EXISTS')
    expect(sameId.body.errors).toHaveProperty('id')
    expect(wrongType.statusCode).toBe(400)
    expect(wrongType.body.code).toBe('INVALID_FIELD_TYPE')
    expect(malformed.statusCode).toBe(422)
    expect(lockedOption.statusCode).toBe(403)
    expect(lockedOption.body.code).toBe('FIELD_LOCKED')
  })
})
