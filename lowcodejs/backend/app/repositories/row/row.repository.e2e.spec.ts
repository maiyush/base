import { FIELD_TYPE } from '@lowcodejs/shared'
import type { Row, Table } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'

import { RowMemoryRepository } from './row.memory.repository'
import RowMongoRepository from './row.mongo.repository'
import type { RowRepository } from './row.repository'

/** A row as a case seeds it: who created it, whether it is in the trash, and values. */
type Seed = {
  readonly creator: string
  readonly trashed: boolean
  readonly titulo?: string
  readonly tags?: string[]
}

/** What a case reads back: the values of the row, by id. */
type Values = { readonly titulo: unknown; readonly tags: unknown }

/** One implementation, and how a case puts rows in it. */
type Subject = {
  readonly rows: RowRepository
  seed(table: Table, seeds: Seed[]): Promise<string[]>
  values(table: Table, id: string): Promise<Values>
}

const TRASHED_AT = new Date('2026-01-01T00:00:00.000Z')

/**
 * The same cases on both implementations (`domain.md` §5.4). The registered
 * one answers with the driver the suite runs on: the Mongo collection, or the
 * Postgres table under `TEST_DATA_DRIVER=postgres`. The memory one keeps the
 * rows in its map.
 */
const IMPLEMENTATIONS = {
  registered: (): Subject => ({
    rows: getInstanceByToken<RowRepository>(RowMongoRepository),
    async seed(table, seeds): Promise<string[]> {
      const collection = await rowCollection(table)
      const ids: string[] = []
      for (const seed of seeds) {
        const _id = new ObjectId().toHexString()
        let trashedAt: Date | null = null
        if (seed.trashed) trashedAt = TRASHED_AT
        await collection.insertOne({
          _id,
          titulo: seed.titulo ?? 'linha',
          tags: seed.tags ?? [],
          creator: seed.creator,
          trashedAt,
        })
        ids.push(_id)
      }
      return ids
    },
    async values(table, id): Promise<Values> {
      const collection = await rowCollection(table)
      const row = await collection.findOne({ _id: id })
      return { titulo: row?.titulo ?? null, tags: row?.tags ?? [] }
    },
  }),
  memory: (): Subject => {
    const rows = new RowMemoryRepository(TRASHED_AT)
    return {
      rows,
      async seed(table, seeds): Promise<string[]> {
        return seeds.map((seed) => {
          const _id = new ObjectId().toHexString()
          let trashedAt: Date | null = null
          if (seed.trashed) trashedAt = TRASHED_AT
          const row: Row = {
            _id,
            titulo: seed.titulo ?? 'linha',
            tags: seed.tags ?? [],
            creator: seed.creator,
            trashedAt,
            createdAt: TRASHED_AT,
            updatedAt: TRASHED_AT,
          }
          rows.of(table.slug).push(row)
          return _id
        })
      },
      async values(table, id): Promise<Values> {
        const row = rows.of(table.slug).find((item) => item._id === id)
        return { titulo: row?.titulo ?? null, tags: row?.tags ?? [] }
      },
    }
  },
} satisfies Record<string, () => Subject>

describe.each(Object.entries(IMPLEMENTATIONS))(
  'RowRepository (%s)',
  (_name, make) => {
    let subject: Subject
    let table: Table
    const owner = new ObjectId().toHexString()
    const other = new ObjectId().toHexString()

    beforeEach(async () => {
      await resetTableSuite({ dynamic: true })
      const { user } = await createAuthenticatedUser()
      const seeded = await seedTable({
        owner: user._id,
        slug: 'contrato-linhas',
        fields: [
          fieldPayload({ name: 'Titulo', slug: 'titulo' }),
          fieldPayload({
            name: 'Tags',
            slug: 'tags',
            type: FIELD_TYPE.DROPDOWN,
            multiple: true,
            dropdown: [
              { id: 'a', label: 'A' },
              { id: 'b', label: 'B' },
              { id: 'c', label: 'C' },
            ],
          }),
        ],
        withTrash: true,
      })
      table = seeded.table
      subject = make()
    })

    it('trash moves only the live rows of the batch', async () => {
      const [live, trashed] = await subject.seed(table, [
        { creator: owner, trashed: false },
        { creator: owner, trashed: true },
      ])
      const ids = [String(live), String(trashed)]

      expect(await subject.rows.bulkTrash({ table, ids })).toBe(1)
      expect((await subject.rows.deletableIds({ table, ids })).sort()).toEqual(
        [...ids].sort(),
      )
    })

    it('restore takes back only the trashed rows', async () => {
      const ids = await subject.seed(table, [
        { creator: owner, trashed: true },
        { creator: owner, trashed: false },
      ])

      expect(await subject.rows.bulkRestore({ table, ids })).toBe(1)
      expect(await subject.rows.deletableIds({ table, ids })).toEqual([])
    })

    it('the creator narrows every batch to the own rows', async () => {
      const ids = await subject.seed(table, [
        { creator: owner, trashed: true },
        { creator: other, trashed: true },
      ])

      expect(
        await subject.rows.deletableIds({ table, ids, creatorId: owner }),
      ).toEqual([ids[0]])
      expect(
        await subject.rows.bulkDelete({ table, ids, creatorId: owner }),
      ).toBe(1)
      expect(await subject.rows.deletableIds({ table, ids })).toEqual([ids[1]])
    })

    it('delete never touches a live row', async () => {
      const ids = await subject.seed(table, [
        { creator: owner, trashed: false },
      ])

      expect(await subject.rows.bulkDelete({ table, ids })).toBe(0)
      expect(await subject.rows.bulkTrash({ table, ids })).toBe(1)
    })

    it('empty trash removes the trash of the table, or of the creator', async () => {
      const ids = await subject.seed(table, [
        { creator: owner, trashed: true },
        { creator: other, trashed: true },
        { creator: owner, trashed: false },
      ])

      expect(await subject.rows.emptyTrash(table, other)).toBe(1)
      expect(await subject.rows.emptyTrash(table)).toBe(1)
      expect(await subject.rows.deletableIds({ table, ids })).toEqual([])
      expect(await subject.rows.bulkTrash({ table, ids })).toBe(1)
    })

    it('pull takes the values out of every row, keeping the rest', async () => {
      const ids = await subject.seed(table, [
        { creator: owner, trashed: false, tags: ['a', 'b'] },
        { creator: owner, trashed: false, tags: ['c'] },
      ])

      expect(await subject.rows.pullValues(table, 'tags', ['a', 'c'])).toBe(2)
      expect((await subject.values(table, String(ids[0]))).tags).toEqual(['b'])
      expect((await subject.values(table, String(ids[1]))).tags).toEqual([])
      expect(await subject.rows.pullValues(table, 'tags', [])).toBe(0)
    })

    it('clear field empties it in every row that has it', async () => {
      const ids = await subject.seed(table, [
        { creator: owner, trashed: false, titulo: 'um' },
      ])

      expect(await subject.rows.clearField(table, 'titulo')).toBe(1)
      expect((await subject.values(table, String(ids[0]))).titulo).toBeNull()
      expect(await subject.rows.clearField(table, 'titulo')).toBe(0)
    })

    it('clear value nulls only the rows holding that value', async () => {
      const ids = await subject.seed(table, [
        { creator: owner, trashed: false, titulo: 'alvo' },
        { creator: owner, trashed: false, titulo: 'outro' },
      ])

      expect(await subject.rows.clearFieldValue(table, 'titulo', 'alvo')).toBe(
        1,
      )
      expect((await subject.values(table, String(ids[0]))).titulo).toBeNull()
      expect((await subject.values(table, String(ids[1]))).titulo).toBe('outro')
    })

    it('field values read the live rows, or all of them', async () => {
      await subject.seed(table, [
        { creator: owner, trashed: false, titulo: 'vivo' },
        { creator: owner, trashed: true, titulo: 'lixo' },
      ])

      expect(await subject.rows.fieldValues(table, 'titulo')).toEqual(['vivo'])
      expect(
        (
          await subject.rows.fieldValues(table, 'titulo', {
            includeTrashed: true,
          })
        ).sort(),
      ).toEqual(['lixo', 'vivo'])
    })

    it('references count the rows citing the value in a known path', async () => {
      await subject.seed(table, [
        { creator: owner, trashed: false, titulo: 'alvo' },
        { creator: owner, trashed: false, titulo: 'outro' },
      ])

      expect(
        await subject.rows.countReferences(table, ['titulo'], 'alvo'),
      ).toBe(1)
      expect(await subject.rows.countReferences(table, [], 'alvo')).toBe(0)
    })

    it('count live leaves the trash out', async () => {
      await subject.seed(table, [
        { creator: owner, trashed: false },
        { creator: owner, trashed: false },
        { creator: owner, trashed: true },
      ])

      expect(await subject.rows.countLive(table)).toBe(2)
    })

    it('audit reads who created the row, or null for none', async () => {
      const [id] = await subject.seed(table, [
        { creator: owner, trashed: false },
      ])

      const audit = await subject.rows.findAudit(table, String(id))
      expect(String(audit?.creator)).toBe(owner)
      expect(
        await subject.rows.findAudit(table, new ObjectId().toHexString()),
      ).toBeNull()
    })
  },
)
