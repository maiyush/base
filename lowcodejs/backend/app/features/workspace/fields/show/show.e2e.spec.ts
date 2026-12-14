import { FIELD_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { addField, provisionTable } from '#tests/table-api-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

describe('E2E Table Field Show Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  describe('GET /tables/:slug/fields/:_id', () => {
    it('must return the field successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const { table, fields } = await seedTable({
        owner: user._id,
        fields: [
          fieldPayload({
            name: 'My Field',
            slug: 'my-field',
            type: FIELD_TYPE.TEXT_SHORT,
            // Explicit because `fieldPayload` stores `null` in the widths, and
            // `null` **prevents** the schema default. Without this the case asserted
            // 50 and 10 — the defaults — against a fixture that makes them
            // impossible; declared here, it tests what really matters:
            // that the route returns what was stored.
            widthInForm: 50,
            widthInList: 10,
          }),
        ],
        name: 'My Table',
        slug: 'my-table',
        description: 'My description',
      })
      const field = itemAt(fields, 0)

      const response = await supertest(kernel.server)
        .get(`/tables/${table.slug}/fields/${field._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.name).toBe('My Field')
      expect(response.body.type).toBe(FIELD_TYPE.TEXT_SHORT)
      expect(response.body.widthInForm).toBe(50)
      expect(response.body.widthInList).toBe(10)
    })

    it('opens the trash field with trashed; a field of another table, non-existent and malformed id do not', async () => {
      const { cookies } = await createAuthenticatedUser()
      const table = await provisionTable(cookies, 'Ler Campo')
      const other = await provisionTable(cookies, 'Outra')
      const trashed = await addField(cookies, table.slug, {
        name: 'Lixo',
        type: 'TEXT_SHORT',
      })
      await supertest(kernel.server)
        .patch(`/tables/${table.slug}/fields/${trashed._id}/archive`)
        .set('Cookie', cookies)
        .expect(200)
      const read = (id: string): supertest.Test =>
        supertest(kernel.server)
          .get(`/tables/${table.slug}/fields/${id}`)
          .set('Cookie', cookies)

      const fromTrash = await read(trashed._id)
      const foreign = await read(other.nameId)
      const missing = await read('000000000000000000000000')
      const malformed = await read('abc')

      expect(fromTrash.statusCode).toBe(200)
      expect(fromTrash.body.trashed).toBe(true)
      expect(foreign.statusCode).toBe(404)
      expect(foreign.body.code).toBe('FIELD_NOT_FOUND')
      expect(missing.statusCode).toBe(404)
      expect(missing.body.code).toBe('FIELD_NOT_FOUND')
      expect(malformed.statusCode).toBe(422)
      expect(malformed.body.code).toBe('VALIDATION_ERROR')
    })
  })
})
