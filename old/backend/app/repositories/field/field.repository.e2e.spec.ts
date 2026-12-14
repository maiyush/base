import { FIELD_TYPE, FieldPresets } from '@lowcodejs/shared'
import type { Field } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { stores } from '#tests/stores-fixtures'

import { FieldMemoryRepository } from './field.memory.repository'
import FieldMongoRepository from './field.mongo.repository'
import type { FieldRepository } from './field.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): FieldRepository =>
    getInstanceByToken<FieldRepository>(FieldMongoRepository),
  memory: (): FieldRepository => new FieldMemoryRepository(),
} satisfies Record<string, () => FieldRepository>

const NOW = new Date('2026-10-16T12:00:00.000Z')

const TABLE_ID = '0000000000000000000000b1'

describe.each(Object.entries(IMPLEMENTATIONS))(
  'FieldRepository (%s)',
  (_name, make) => {
    let fields: FieldRepository

    beforeEach(async () => {
      await stores.fields.collection().deleteMany({})
      fields = make()
    })

    async function open(overrides: Partial<Field> = {}): Promise<Field> {
      return fields.open({
        ...FieldPresets.create({
          name: 'Status',
          slug: 'status',
          type: FIELD_TYPE.TEXT_SHORT,
        }),
        ...overrides,
      })
    }

    it('open fills the stored defaults and reads back by id', async () => {
      const opened = await open()

      expect(opened).toMatchObject({
        name: 'Status',
        slug: 'status',
        trashed: false,
        validations: [],
        dropdown: [],
      })
      expect(await fields.findActiveById(opened._id)).toMatchObject({
        _id: opened._id,
        slug: 'status',
      })
    })

    it('openMany keeps the order given', async () => {
      const opened = await fields.openMany([
        FieldPresets.create({ name: 'A', slug: 'a', type: 'TEXT_SHORT' }),
        FieldPresets.create({ name: 'B', slug: 'b', type: 'TEXT_SHORT' }),
      ])

      expect(opened.map((field) => field.slug)).toEqual(['a', 'b'])
    })

    it('findInScope reaches only a field of the scope', async () => {
      const opened = await open()
      const other = await open({ slug: 'outro' })
      const scope = { fields: [{ _id: opened._id }] }

      expect((await fields.findInScope(scope, opened._id))?.id).toBe(opened._id)
      // Of another table, the same answer as a field that does not exist.
      expect(await fields.findInScope(scope, other._id)).toBeNull()
      expect(await fields.detailInScope(scope, other._id)).toBeNull()
    })

    it('findInScope sees the trash only when asked', async () => {
      const opened = await open({ trashed: true, trashedAt: NOW })
      const scope = { fields: [{ _id: opened._id }] }

      expect(await fields.findInScope(scope, opened._id)).toBeNull()
      expect(
        await fields.detailInScope(scope, opened._id, { includeTrashed: true }),
      ).toMatchObject({ _id: opened._id, trashed: true })
    })

    it('save writes what the transition changed', async () => {
      const opened = await open({
        permissions: FieldPresets.permissions(true, false, true),
      })
      const scope = { fields: [{ _id: opened._id }] }
      const field = await fields.findInScope(scope, opened._id)
      if (!field) throw new Error('field not opened')
      field.sendToTrash(NOW)

      const saved = await fields.save(field)

      expect(saved).toMatchObject({
        _id: opened._id,
        trashed: true,
        showInFilter: false,
        trashedConfig: {
          permissions: FieldPresets.permissions(true, false, true),
        },
      })
      expect(await fields.findActiveById(opened._id)).toBeNull()
    })

    it('writes by intention: group, relationship, options', async () => {
      const opened = await open({ type: FIELD_TYPE.DROPDOWN })

      expect(
        await fields.assignGroup(opened._id, { slug: 'itens' }),
      ).toMatchObject({ group: { slug: 'itens' } })

      const relationship = {
        table: { _id: TABLE_ID, slug: 'clientes' },
        field: { _id: '0000000000000000000000c9', slug: 'nome' },
        order: 'asc' as const,
      }
      await fields.setRelationship(opened._id, relationship, { multiple: true })
      expect(await fields.isMultiple(opened._id)).toBe(true)
      expect(await fields.hasRelationship(opened._id)).toBe(true)
      expect(await fields.activeIdsPointingTo(TABLE_ID)).toEqual([opened._id])

      await fields.followTableSlug(TABLE_ID, 'pessoas')
      expect(
        (await fields.findActiveById(opened._id))?.relationship?.table,
      ).toMatchObject({ slug: 'pessoas' })

      const option = { id: 'a', label: 'Alta', color: null }
      expect(
        (await fields.addDropdownOption(opened._id, option))?.dropdown,
      ).toMatchObject([option])
      // The same exact label again: the race is closed by the write.
      expect(
        await fields.addDropdownOption(opened._id, { ...option, id: 'b' }),
      ).toBeNull()
      expect((await fields.writeDropdown(opened._id, []))?.dropdown).toEqual([])
    })

    it('retargetRelationship writes the whole subdocument when asked', async () => {
      const opened = await open({ type: FIELD_TYPE.RELATIONSHIP })
      const target = {
        table: { _id: '0000000000000000000000b2', slug: 'pedidos' },
        field: { _id: '0000000000000000000000c2', slug: 'titulo' },
        order: 'desc' as const,
      }

      expect(await fields.hasRelationship(opened._id)).toBe(false)
      const retargeted = await fields.retargetRelationship(
        opened._id,
        target,
        true,
      )

      expect(retargeted?.relationship).toMatchObject(target)
    })

    it('markTrashed, delete and deleteMany', async () => {
      const a = await open({ slug: 'a' })
      const b = await open({ slug: 'b' })
      const c = await open({ slug: 'c' })

      await fields.markTrashed(a._id, NOW)
      expect(await fields.findActiveById(a._id)).toBeNull()

      await fields.delete(b._id)
      await fields.deleteMany([c._id])

      expect(await fields.findActiveById(b._id)).toBeNull()
      expect(await fields.findActiveById(c._id)).toBeNull()
    })

    it('a write on a missing field throws where it must exist', async () => {
      await expect(
        fields.setRelationship('ffffffffffffffffffffffff', null),
      ).rejects.toThrow()
      await expect(
        fields.markTrashed('ffffffffffffffffffffffff', NOW),
      ).rejects.toThrow()
    })
  },
)
