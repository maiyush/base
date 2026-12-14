import { TABLE_PROFILE, TABLE_TYPE } from '@lowcodejs/shared'
import type { Table, TableModelPayload } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { PgIdentifier } from '#core/pg-identifier'
import { stores } from '#tests/stores-fixtures'

import { TableMemoryRepository } from './table.memory.repository'
import TableMongoRepository from './table.mongo.repository'
import type { TableRepository } from './table.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): TableRepository =>
    getInstanceByToken<TableRepository>(TableMongoRepository),
  memory: (): TableRepository => new TableMemoryRepository(),
} satisfies Record<string, () => TableRepository>

const OWNER = new ObjectId().toHexString()

describe.each(Object.entries(IMPLEMENTATIONS))(
  'TableRepository (%s)',
  (_name, make) => {
    let tables: TableRepository

    beforeEach(async () => {
      await stores.tables.collection().deleteMany({})
      tables = make()
    })

    async function open(
      overrides: Partial<TableModelPayload> = {},
    ): Promise<Table> {
      return tables.open({
        name: 'Clientes',
        slug: 'clientes',
        owner: OWNER,
        type: TABLE_TYPE.TABLE,
        members: [{ user: OWNER, profile: TABLE_PROFILE.OWNER }],
        ...overrides,
      })
    }

    it('open then findActiveBySlug returns the registry state', async () => {
      const opened = await open({ description: 'Base' })

      const table = await tables.findActiveBySlug('clientes')

      expect(table?.snapshot()).toMatchObject({
        id: opened._id,
        name: 'Clientes',
        slug: 'clientes',
        description: 'Base',
        owner: OWNER,
        members: [{ user: OWNER, profile: TABLE_PROFILE.OWNER }],
        trashed: false,
      })
      expect(table?.isOwnedBy(OWNER)).toBe(true)
    })

    /**
     * A slug over 63 bytes keeps its first 50 characters and a 48-bit SHA-1
     * suffix, the only physical identity of the Postgres table. A real
     * collision cannot be produced in a test: only the predicate matters.
     */
    it('physicalNameTaken never flags a slug that fits, nor the table itself', async () => {
      const long = 'a'.repeat(80)
      const opened = await open({ slug: long })
      const physical = PgIdentifier.fit(long)

      expect(physical).toHaveLength(63)
      expect(physical.startsWith('a'.repeat(50))).toBe(true)
      expect(await tables.physicalNameTaken('clientes')).toBe(false)
      expect(await tables.physicalNameTaken(long, opened._id)).toBe(false)
    })

    it('save writes the registry and answers the read', async () => {
      const opened = await open()
      const table = await tables.findActiveBySlug('clientes')
      if (!table) throw new Error('table not opened')
      table.rename('Pessoas', 'pessoas', { slugTaken: false })
      table.edit({ description: 'Nova', fieldOrderList: ['x'] })

      const saved = await tables.save(table)

      expect(saved).toMatchObject({
        _id: opened._id,
        name: 'Pessoas',
        slug: 'pessoas',
        description: 'Nova',
        fieldOrderList: ['x'],
      })
      expect(await tables.findActiveBySlug('clientes')).toBeNull()
    })

    it('trash and restore act only on their side', async () => {
      const live = await open({ slug: 'viva' })
      const other = await open({ slug: 'outra' })

      expect(await tables.trash([live._id], new Date())).toBe(1)
      expect(await tables.trash([live._id], new Date())).toBe(0)
      expect(await tables.findTrashedBySlug('viva')).not.toBeNull()
      expect(
        (await tables.findTrashedByIds([live._id, other._id])).map(
          (table) => table.id,
        ),
      ).toEqual([live._id])
      expect(await tables.restore([live._id, other._id])).toBe(1)
      expect((await tables.findActiveByIds([live._id, other._id])).length).toBe(
        2,
      )
    })

    it('slug questions count the trash only where they say so', async () => {
      const trashed = await open({ slug: 'lixo' })
      await tables.trash([trashed._id], new Date())
      await open({ slug: 'cliente-2' })

      expect(await tables.slugInUse('lixo')).toBe(true)
      expect(await tables.activeSlugTaken('lixo')).toBe(false)
      expect(await tables.activeSlugTaken('cliente-2')).toBe(true)
      expect((await tables.slugsStartingWith('cliente')).sort()).toEqual([
        'cliente-2',
      ])
    })

    it('reads by id or slug, trash included where it says', async () => {
      const opened = await open()
      await tables.trash([opened._id], new Date())

      expect(await tables.detail(opened._id)).toMatchObject({ trashed: true })
      expect(await tables.detailBySlug('clientes')).not.toBeNull()
      expect(await tables.trashedDetailBySlug('clientes')).not.toBeNull()
      expect(await tables.activeDetail(opened._id)).toBeNull()
      expect(await tables.activeDetailBySlug('clientes')).toBeNull()
      expect(await tables.slugOf(opened._id)).toBe('clientes')
    })

    it('existence, names and references', async () => {
      const opened = await open()
      const missing = new ObjectId().toHexString()

      expect(await tables.existingIds([opened._id, missing, 'lixo'])).toEqual(
        new Set([opened._id]),
      )
      expect(await tables.namesByIds([opened._id])).toEqual(
        new Map([[opened._id, 'Clientes']]),
      )
      expect(
        (await tables.findManyByRefs(['clientes'])).map((table) => table._id),
      ).toEqual([opened._id])
      expect(await tables.ownsActiveTables(OWNER)).toBe(true)
    })

    it('pages by name and counts the match', async () => {
      await open({ name: 'Beta', slug: 'beta' })
      await open({ name: 'Alfa', slug: 'alfa' })
      await open({ name: 'Gama', slug: 'gama' })

      const criteria = { trashed: false, type: TABLE_TYPE.TABLE }
      const page = await tables.pageMatching({
        criteria,
        sort: { name: 'asc' },
        skip: 1,
        limit: 1,
      })

      expect(page.map((table) => table.slug)).toEqual(['beta'])
      expect(await tables.countMatching(criteria)).toBe(3)
      expect(await tables.countMatching({ ...criteria, search: 'alf' })).toBe(1)
    })

    it('the field paths write fields, orders, schema, groups and scripts', async () => {
      const opened = await open({ fieldOrderList: ['a'] })
      const field = new ObjectId().toHexString()

      await tables.attachField(opened._id, {
        fieldId: field,
        schema: {},
        positions: {
          fieldOrderList: 0,
          fieldOrderForm: 0,
          fieldOrderFilter: 0,
          fieldOrderDetail: 0,
        },
      })
      expect((await tables.detail(opened._id))?.fieldOrderList).toEqual([
        field,
        'a',
      ])

      await tables.detachField(opened._id, { id: field, slug: 'campo' })
      expect((await tables.detail(opened._id))?.fieldOrderList).toEqual(['a'])

      const written = await tables.writeFieldLayout(opened._id, {
        fieldOrderForm: ['b'],
      })
      expect(written?.fieldOrderForm).toEqual(['b'])

      const scripted = await tables.writeMethodCode(
        opened._id,
        'beforeSave',
        'x()',
      )
      expect(scripted?.methods.beforeSave.code).toBe('x()')
    })

    it('delete removes the document', async () => {
      const opened = await open()

      await tables.delete(opened._id)

      expect(await tables.detail(opened._id)).toBeNull()
    })
  },
)
