import {
  FIELD_FORMAT,
  FIELD_TYPE,
  TABLE_PERMISSION,
  TABLE_STYLE,
  FieldPresets,
} from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { provisionTable } from '#tests/table-api-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

const COLUMNS = [
  { id: 'a-fazer', label: 'A fazer', color: '#3b82f6' },
  { id: 'fazendo', label: 'Fazendo', color: '#f59e0b' },
  { id: 'feito', label: 'Feito', color: '#22c55e' },
]

const ROUTE = '/tables/products/rows/bulk-move-list'

let cookies: string[] = []

/** Creates a card and returns the id. */
async function card(
  titulo: string,
  list: string | null,
  ordem?: string,
): Promise<string> {
  const payload: Record<string, unknown> = { titulo }
  if (list) payload.lista = [list]
  if (ordem) payload['ordem-kanban'] = ordem

  const response = await supertest(kernel.server)
    .post('/tables/products/rows')
    .set('Cookie', cookies)
    .send(payload)

  expect(response.status).toBe(201)
  return response.body._id
}

async function read(id: string): Promise<Record<string, unknown>> {
  const response = await supertest(kernel.server)
    .get(`/tables/products/rows/${id}`)
    .set('Cookie', cookies)

  expect(response.status).toBe(200)
  return response.body
}

describe('E2E Bulk Move List Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })

    const auth = await createAuthenticatedUser()
    cookies = auth.cookies

    await seedTable({
      owner: auth.user._id,
      style: TABLE_STYLE.KANBAN,
      fields: [
        fieldPayload({ name: 'Título', slug: 'titulo' }),
        fieldPayload({
          name: 'Lista',
          slug: 'lista',
          type: FIELD_TYPE.DROPDOWN,
          dropdown: COLUMNS,
        }),
        // `locked`, as the board creates it: it is what separates "a field managed by the
        // view" from "a business field".
        fieldPayload({
          name: 'Ordem Kanban',
          slug: 'ordem-kanban',
          type: FIELD_TYPE.TEXT_SHORT,
          format: FIELD_FORMAT.INTEGER,
          locked: true,
          permissions: FieldPresets.permissions(true, true, true),
        }),
      ],
    })
  })

  describe('PATCH /tables/:slug/rows/bulk-move-list', () => {
    it('move a coluna inteira preservando a ordem relativa', async () => {
      const first = await card('Primeiro', 'a-fazer', '1')
      const second = await card('Segundo', 'a-fazer', '2')
      const third = await card('Terceiro', 'a-fazer', '3')

      const response = await supertest(kernel.server)
        .patch(ROUTE)
        .set('Cookie', cookies)
        .send({ from: 'a-fazer', to: 'fazendo' })

      expect(response.status).toBe(200)
      expect(response.body.moved).toBe(3)
      expect(response.body.skipped).toBe(0)
      expect(response.body.remaining).toBe(0)

      const rows = await Promise.all([first, second, third].map(read))

      for (const row of rows) expect(row.lista).toEqual(['fazendo'])

      // The relative order of the source survives the transfer.
      expect(rows.map((row) => Number(row['ordem-kanban']))).toEqual([1, 2, 3])
    })

    it('puts the arriving ones after those already at the destination', async () => {
      const jaEstava = await card('Já estava', 'fazendo', '1')
      const chegando = await card('Chegando', 'a-fazer', '1')

      const response = await supertest(kernel.server)
        .patch(ROUTE)
        .set('Cookie', cookies)
        .send({ from: 'a-fazer', to: 'fazendo' })

      expect(response.body.moved).toBe(1)

      // Whoever was already there was not shuffled; whoever arrived went in after.
      expect((await read(jaEstava))['ordem-kanban']).toBe('1')
      expect((await read(chegando))['ordem-kanban']).toBe('2')
    })

    it('accepts "no column" on both sides', async () => {
      const solto = await card('Sem lista', null)

      const entrando = await supertest(kernel.server)
        .patch(ROUTE)
        .set('Cookie', cookies)
        .send({ from: null, to: 'feito' })

      expect(entrando.body.moved).toBe(1)
      expect((await read(solto)).lista).toEqual(['feito'])

      const saindo = await supertest(kernel.server)
        .patch(ROUTE)
        .set('Cookie', cookies)
        .send({ from: 'feito', to: null })

      expect(saindo.body.moved).toBe(1)
      expect((await read(solto)).lista).toEqual([])
    })

    it('does not run the card automations', async () => {
      // The template `beforeSave` sends an e-mail on each change of `lista`. Here
      // it writes to a field, which is what can be observed from inside the test: if
      // the script had run, `titulo` would have been rewritten.
      await supertest(kernel.server)
        .put('/tables/products')
        .set('Cookie', cookies)
        .send({
          methods: {
            beforeSave: { code: "field.set('titulo', 'AUTOMACAO RODOU')" },
            afterSave: { code: null },
            onLoad: { code: null },
          },
        })

      const alvo = await card('Intacto', 'a-fazer', '1')

      const response = await supertest(kernel.server)
        .patch(ROUTE)
        .set('Cookie', cookies)
        .send({ from: 'a-fazer', to: 'fazendo' })

      expect(response.body.moved).toBe(1)
      expect((await read(alvo)).titulo).toBe('Intacto')
    })

    it('refuses a non-existent column, without writing anything', async () => {
      const alvo = await card('Fica', 'a-fazer', '1')

      const destino = await supertest(kernel.server)
        .patch(ROUTE)
        .set('Cookie', cookies)
        .send({ from: 'a-fazer', to: 'coluna-inventada' })

      expect(destino.status).toBe(400)

      const origem = await supertest(kernel.server)
        .patch(ROUTE)
        .set('Cookie', cookies)
        .send({ from: 'coluna-inventada', to: 'feito' })

      expect(origem.status).toBe(400)
      expect((await read(alvo)).lista).toEqual(['a-fazer'])
    })

    it('refuses a source equal to the destination', async () => {
      const response = await supertest(kernel.server)
        .patch(ROUTE)
        .set('Cookie', cookies)
        .send({ from: 'a-fazer', to: 'a-fazer' })

      expect(response.status).toBe(400)
    })

    /**
     * The vector the security review closed: the old design accepted
     * `orderFieldSlug` from the client, and `"trashed"` would store `"1"`, `"2"`… in the trash
     * field — a column transfer making the cards vanish. Today
     * no slug comes from the body, so the extra payload is simply ignored.
     */
    it('ignores a field slug coming from the body', async () => {
      const alvo = await card('Vivo', 'a-fazer', '1')

      const response = await supertest(kernel.server)
        .patch(ROUTE)
        .set('Cookie', cookies)
        .send({
          from: 'a-fazer',
          to: 'fazendo',
          orderFieldSlug: 'trashed',
          listFieldSlug: 'creator',
        })

      expect(response.status).toBe(200)

      const row = await read(alvo)
      expect(row.trashed).not.toBe(true)
      expect(row.lista).toEqual(['fazendo'])
      expect(row['ordem-kanban']).toBe('1')
    })

    it('an empty column answers zero, without error', async () => {
      const response = await supertest(kernel.server)
        .patch(ROUTE)
        .set('Cookie', cookies)
        .send({ from: 'feito', to: 'a-fazer' })

      expect(response.status).toBe(200)
      expect(response.body).toMatchObject({
        moved: 0,
        skipped: 0,
        remaining: 0,
      })
    })

    it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and moves nothing', async () => {
      const alvo = await card('Fica', 'a-fazer', '1')
      const viewer = await createTableViewer([TABLE_PERMISSION.UPDATE_ROW])
      await stores.tables
        .collection()
        .updateOne(
          { slug: 'products' },
          { $set: { permissions: viewer.permissions } },
        )

      const response = await supertest(kernel.server)
        .patch(ROUTE)
        .set('Cookie', viewer.cookies)
        .send({ from: 'a-fazer', to: 'feito' })

      expect(response.status).toBe(403)
      expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
      expect((await read(alvo)).lista).toEqual(['a-fazer'])
    })

    it('requires a session', async () => {
      const response = await supertest(kernel.server)
        .patch(ROUTE)
        .send({ from: 'a-fazer', to: 'fazendo' })

      expect(response.status).toBe(401)
    })

    it('answers moved, skipped and remaining; without `to` 422 and without dropdown 404', async () => {
      await card('Um', 'a-fazer', '1')
      const plain = await provisionTable(cookies, 'Sem Dropdown')

      const moved = await supertest(kernel.server)
        .patch(ROUTE)
        .set('Cookie', cookies)
        .send({ from: 'a-fazer', to: 'feito' })
      const noTarget = await supertest(kernel.server)
        .patch(ROUTE)
        .set('Cookie', cookies)
        .send({ from: 'a-fazer' })
      const noDropdown = await supertest(kernel.server)
        .patch(`/tables/${plain.slug}/rows/bulk-move-list`)
        .set('Cookie', cookies)
        .send({ from: 'a', to: 'b' })

      expect(moved.body).toEqual({ moved: 1, skipped: 0, remaining: 0 })
      expect(noTarget.status).toBe(422)
      expect(noTarget.body.code).toBe('VALIDATION_ERROR')
      expect(noDropdown.status).toBe(404)
      expect(noDropdown.body.code).toBe('FIELD_NOT_FOUND')
    })
  })
})
