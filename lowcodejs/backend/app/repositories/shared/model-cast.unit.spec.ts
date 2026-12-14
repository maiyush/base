import { ObjectId, type Document } from 'mongodb'
import { describe, expect, it } from 'vitest'

import type { FieldSpec } from '#core/define-model'
import { WriteRefusalError } from '#core/write-refusal'
import { ModelCast, WRITE } from '#repositories/shared/model-cast'
import { ModelEntity } from '#repositories/shared/model-entity'
import { ModelUpdate } from '#repositories/shared/model-update'
import { ObjectIds } from '#repositories/shared/object-id'
import { itemAt } from '#tests/item-fixtures'

/**
 * The cast Mongoose did on its own and the driver does not. Without it
 * `{ _id: '...' }` silently matches zero documents — the cheapest defect
 * to commit and the most expensive to find in the migration to the driver.
 *
 * Inputs typed as `Document` on purpose: it is what the driver receives, and it
 * leaves the outputs free of assertions.
 */

const ID = '507f1f77bcf86cd799439011'

/** The refusal the use-case translates into the 400 `INVALID_ID`. */
const INVALID_ID = (value: string): unknown =>
  expect.objectContaining({ refusal: { kind: 'INVALID_ID', value } })
const OTHER = '507f1f77bcf86cd799439012'

const FIELDS: Record<string, FieldSpec> = {
  _id: { kind: 'objectId' },
  name: { kind: 'string', required: true },
  password: { kind: 'string', hidden: true },
  group: { kind: 'objectId', ref: 'UserGroup' },
  groups: { kind: 'array', of: { kind: 'objectId', ref: 'UserGroup' } },
  members: {
    kind: 'array',
    of: {
      kind: 'subdocument',
      withId: true,
      fields: {
        user: { kind: 'objectId', ref: 'User', required: true },
        profile: { kind: 'string', default: 'VIEWER' },
      },
    },
  },
  relationship: {
    kind: 'subdocument',
    default: null,
    fields: {
      table: {
        kind: 'object',
        fields: { _id: { kind: 'objectId' }, slug: { kind: 'string' } },
      },
    },
  },
  createdAt: { kind: 'date' },
  order: { kind: 'number', default: 0 },
  _schema: { kind: 'mixed', default: (): Record<string, unknown> => ({}) },
}

describe('specAt', () => {
  it('goes down into object, subdocument and list through the dotted path', () => {
    expect(ModelCast.specAt(FIELDS, 'members.user')?.kind).toBe('objectId')
    expect(ModelCast.specAt(FIELDS, 'members.0.user')?.kind).toBe('objectId')
    expect(ModelCast.specAt(FIELDS, 'relationship.table._id')?.kind).toBe(
      'objectId',
    )
    expect(ModelCast.specAt(FIELDS, 'nope.x')).toBeUndefined()
  })
})

describe('castFilter', () => {
  it('converts an id as text where the field is objectId, and only there', () => {
    const filter: Document = { _id: ID, name: ID, group: ID }
    const out = ModelCast.castFilter(FIELDS, filter)
    expect(out._id).toBeInstanceOf(ObjectId)
    expect(out.group).toBeInstanceOf(ObjectId)
    expect(out.name).toBe(ID)
  })

  it('crosses $and/$or, $in and the element of a list', () => {
    const filter: Document = {
      $or: [{ groups: ID }, { 'members.user': { $in: [ID, OTHER] } }],
      _id: { $ne: ID },
    }
    const out = ModelCast.castFilter(FIELDS, filter)
    expect(out.$or[0].groups).toBeInstanceOf(ObjectId)
    const inList: unknown[] = out.$or[1]['members.user'].$in
    expect(inList.every((item) => item instanceof ObjectId)).toBe(true)
    expect(out._id.$ne).toBeInstanceOf(ObjectId)
  })

  it('does not touch text that is not an id nor an operator without a value', () => {
    const filter: Document = { group: 'nao-e-id', name: { $exists: true } }
    const out = ModelCast.castFilter(FIELDS, filter)
    expect(out.group).toBe('nao-e-id')
    expect(out.name).toEqual({ $exists: true })
  })

  it('converts a boolean into text and a number in a text path', () => {
    const out = ModelCast.castUpdate(FIELDS, {
      $set: { name: 7, 'members.0.profile': true },
    })
    expect(out.$set.name).toBe('7')
    expect(out.$set['members.0.profile']).toBe('true')
    const spec: FieldSpec = { kind: 'boolean' }
    expect(ModelCast.castValue(spec, 'true')).toBe(true)
    expect(ModelCast.castValue(spec, '0')).toBe(false)
    expect(ModelCast.castValue(spec, 'sim')).toBe('sim')
  })

  it('converts date and number into text', () => {
    const filter: Document = { createdAt: { $gt: '2026-01-01' }, order: '5' }
    const out = ModelCast.castFilter(FIELDS, filter)
    expect(out.createdAt.$gt).toBeInstanceOf(Date)
    expect(out.order).toBe(5)
  })
})

describe('castUpdate', () => {
  it('converts in $set, $push with $each and $pull by subdocument', () => {
    const update: Document = {
      $set: { group: ID, 'members.0.user': OTHER },
      $push: { groups: { $each: [ID] } },
      $pull: { members: { user: ID } },
    }
    const out = ModelCast.castUpdate(FIELDS, update)
    expect(out.$set.group).toBeInstanceOf(ObjectId)
    expect(out.$set['members.0.user']).toBeInstanceOf(ObjectId)
    expect(out.$push.groups.$each[0]).toBeInstanceOf(ObjectId)
    expect(out.$pull.members.user).toBeInstanceOf(ObjectId)
  })

  it('a populated document in place of the id stores the _id, like Mongoose', () => {
    const out = ModelCast.castUpdate(FIELDS, {
      $set: {
        group: { _id: ID, name: 'Grupo' },
        groups: [{ _id: OTHER, name: 'Outro' }, ID],
      },
    })
    expect(out.$set.group).toEqual(new ObjectId(ID))
    expect(out.$set.groups).toEqual([new ObjectId(OTHER), new ObjectId(ID)])
  })

  it('a subdocument with id and timestamps gets both when they are missing', () => {
    const out = ModelCast.castUpdate(FIELDS, {
      $set: { members: [{ user: ID }, { _id: OTHER, user: ID }] },
    })
    const members: Document[] = out.$set.members
    expect(itemAt(members, 0)._id).toBeInstanceOf(ObjectId)
    expect(itemAt(members, 1)._id).toEqual(new ObjectId(OTHER))
  })

  it('strict discards a key outside the shape, in the document and in the group item', () => {
    const out = ModelCast.strictDocument(FIELDS, {
      name: 'a',
      invasor: true,
      'relationship.table._id': ID,
      'nope.x': 1,
      members: [{ user: ID, extra: 1, _id: OTHER }],
    })
    expect(out).toEqual({
      name: 'a',
      'relationship.table._id': ID,
      members: [{ user: ID, _id: OTHER }],
    })
  })

  it('a whole replacement is a document', () => {
    const update: Document = { group: ID, name: 'x' }
    expect(ModelCast.castUpdate(FIELDS, update).group).toBeInstanceOf(ObjectId)
  })
})

describe('applyDefaults', () => {
  it('fills what was missing, including in a list, without touching what came', () => {
    const doc: Document = { name: 'a', members: [{ user: ID }] }
    const out = ModelCast.applyDefaults(FIELDS, doc)
    expect(out.order).toBe(0)
    expect(out.relationship).toBeNull()
    expect(out._schema).toEqual({})
    expect(out.members[0].profile).toBe('VIEWER')
    const given: Document = { name: 'a', order: 7 }
    expect(ModelCast.applyDefaults(FIELDS, given).order).toBe(7)
  })

  it('a default function gives one instance per document', () => {
    const first: Document = { name: 'a' }
    const second: Document = { name: 'b' }
    expect(ModelCast.applyDefaults(FIELDS, first)._schema).not.toBe(
      ModelCast.applyDefaults(FIELDS, second)._schema,
    )
  })
})

describe('hiddenProjection and ModelEntity.toEntity', () => {
  it('hides the hidden field on both paths', () => {
    expect(ModelCast.hiddenProjection(FIELDS)).toEqual({ password: 0 })
    const entity = ModelEntity.toEntity<Document>(FIELDS, {
      _id: new ObjectId(ID),
      password: 'hash',
      group: { _id: new ObjectId(OTHER), name: 'g' },
      groups: [new ObjectId(ID)],
      createdAt: new Date('2026-01-01'),
      __v: 0,
    })
    expect(entity).toEqual({
      _id: ID,
      group: { _id: OTHER, name: 'g' },
      groups: [ID],
      createdAt: new Date('2026-01-01'),
    })
  })
})

describe('invalid id — the Mongoose CastError', () => {
  it('on write, text that is not an ObjectId in a ref field throws 400 INVALID_ID', () => {
    expect(() =>
      ModelCast.castDocument(FIELDS, { group: 'abc' }, WRITE),
    ).toThrow(INVALID_ID('abc'))
    expect(() =>
      ModelCast.castUpdate(FIELDS, { $set: { group: 'abc' } }),
    ).toThrow(INVALID_ID('abc'))
    expect(() =>
      ModelCast.castUpdate(FIELDS, { $push: { groups: 'nao-e-id' } }),
    ).toThrow(INVALID_ID('nao-e-id'))
  })

  it('in the filter and on read the text passes as it is and matches nothing', () => {
    expect(ModelCast.castFilter(FIELDS, { group: 'abc' })).toEqual({
      group: 'abc',
    })
    expect(ModelCast.castDocument(FIELDS, { group: 'abc' })).toEqual({
      group: 'abc',
    })
  })

  it('toObjectId throws the same exception, and not a 500 Error', () => {
    expect(() => ObjectIds.toObjectId('abc')).toThrow(WriteRefusalError)
    expect(ObjectIds.toObjectId(ID)).toEqual(new ObjectId(ID))
  })
})

describe('subdocument updatedAt in $set', () => {
  const fields: Record<string, FieldSpec> = {
    groups: {
      kind: 'array',
      of: {
        kind: 'subdocument',
        withId: true,
        timestamps: true,
        fields: { name: { kind: 'string' } },
      },
    },
  }

  it('every item rewritten by $set gets a new updatedAt, like applyTimestampsToChildren', () => {
    const old = new Date('2026-01-01')
    const cast = ModelUpdate.normalizeUpdate(
      fields,
      {
        $set: {
          groups: [{ _id: ID, name: 'x', createdAt: old, updatedAt: old }],
        },
      },
      { strict: true },
    )
    if (Array.isArray(cast)) throw new Error('update em pipeline')
    const [item] = cast.$set.groups
    expect(item.createdAt).toEqual(old)
    expect(item.updatedAt.getTime()).toBeGreaterThan(old.getTime())

    // Rows turn it off: the edited item is stamped by whoever edits.
    const untouched = ModelUpdate.normalizeUpdate(
      fields,
      {
        $set: {
          groups: [{ _id: ID, name: 'x', createdAt: old, updatedAt: old }],
        },
      },
      { strict: true, touchSubdocuments: false },
    )
    if (Array.isArray(untouched)) throw new Error('update em pipeline')
    expect(untouched.$set.groups[0].updatedAt).toEqual(old)
  })
})
