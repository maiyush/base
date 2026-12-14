import type { Document } from 'mongodb'
import { describe, expect, it } from 'vitest'

import type { FieldSpec } from '#core/define-model'
import { ModelCast } from '#repositories/shared/model-cast'
import { ModelValidation } from '#repositories/shared/model-validation'

/**
 * The `required` and the `enum` that Mongoose's `save()` checked and the switch to the
 * driver had dropped — and its two implicit defaults (empty list,
 * a nested object with a default inside) that `ModelCast.applyDefaults` started restoring.
 */

const FIELDS: Record<string, FieldSpec> = {
  name: { kind: 'string', required: true },
  status: { kind: 'string', enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
  driver: { kind: 'string', enum: ['mongo', 'postgres', null], default: null },
  actions: {
    kind: 'array',
    of: { kind: 'string' },
    enum: ['VIEW', 'CREATE'],
    default: [],
  },
  tags: { kind: 'array', of: { kind: 'string' } },
  counters: {
    kind: 'object',
    fields: {
      processed: { kind: 'number', default: 0 },
      total: { kind: 'number', default: 0 },
    },
  },
  meta: { kind: 'object', fields: { note: { kind: 'string' } } },
  members: {
    kind: 'array',
    of: {
      kind: 'subdocument',
      fields: {
        user: { kind: 'objectId', required: true },
        role: { kind: 'string', enum: ['OWNER', 'EDITOR'] },
      },
    },
  },
}

describe('validateDocument', () => {
  it('accepts the document that respects the shape', () => {
    expect(() =>
      ModelValidation.validateDocument(FIELDS, {
        name: 'x',
        status: 'ACTIVE',
        driver: null,
        actions: ['VIEW'],
        members: [{ user: 'a', role: 'OWNER' }],
      }),
    ).not.toThrow()
  })

  it('refuses a required field missing or null', () => {
    expect(() => ModelValidation.validateDocument(FIELDS, {})).toThrow(
      /http\.model_required name/,
    )
    expect(() =>
      ModelValidation.validateDocument(FIELDS, { name: null }),
    ).toThrow(/http\.model_required name/)
  })

  it('refuses a value outside the enum, and accepts null when the enum lists it', () => {
    expect(() =>
      ModelValidation.validateDocument(FIELDS, { name: 'x', status: 'PENDNG' }),
    ).toThrow(/status/)
    expect(() =>
      ModelValidation.validateDocument(FIELDS, { name: 'x', driver: null }),
    ).not.toThrow()
    expect(() =>
      ModelValidation.validateDocument(FIELDS, { name: 'x', driver: 'mysql' }),
    ).toThrow(/driver/)
  })

  it('an enum on a list holds for each item, as in [String]', () => {
    expect(() =>
      ModelValidation.validateDocument(FIELDS, {
        name: 'x',
        actions: ['VIEW', 'CREATE'],
      }),
    ).not.toThrow()
    expect(() =>
      ModelValidation.validateDocument(FIELDS, {
        name: 'x',
        actions: ['VIEW', 'DROP'],
      }),
    ).toThrow(/actions\.1/)
  })

  it('goes down into a subdocument: the item required and enum', () => {
    expect(() =>
      ModelValidation.validateDocument(FIELDS, {
        name: 'x',
        members: [{ role: 'OWNER' }],
      }),
    ).toThrow(/members\.0\.user/)
    expect(() =>
      ModelValidation.validateDocument(FIELDS, {
        name: 'x',
        members: [{ user: 'a', role: 'BOSS' }],
      }),
    ).toThrow(/members\.0\.role/)
  })
})

describe('validateDocument — the per-type required and the Mongoose custom validator', () => {
  it('an empty string does not satisfy a required String', () => {
    expect(() =>
      ModelValidation.validateDocument(FIELDS, { name: '' }),
    ).toThrow(/name/)
  })

  it('an empty list does not satisfy a required list', () => {
    const fields: Record<string, FieldSpec> = {
      groups: { kind: 'array', of: { kind: 'string' }, required: true },
    }
    expect(() =>
      ModelValidation.validateDocument(fields, { groups: [] }),
    ).toThrow(/groups/)
    expect(() =>
      ModelValidation.validateDocument(fields, { groups: ['a'] }),
    ).not.toThrow()
  })

  it('a missing inline object still has its required children checked', () => {
    // `relationship.table._id` was validated whenever `relationship` existed,
    // even without `table`; a missing subdocument (its own schema) does not go down.
    const fields: Record<string, FieldSpec> = {
      relationship: {
        kind: 'subdocument',
        default: null,
        fields: {
          order: { kind: 'string', default: 'asc' },
          table: {
            kind: 'object',
            fields: { _id: { kind: 'objectId', required: true } },
          },
        },
      },
    }
    expect(() =>
      ModelValidation.validateDocument(fields, {
        relationship: { order: 'asc' },
      }),
    ).toThrow(/relationship\.table\._id/)
    expect(() =>
      ModelValidation.validateDocument(fields, { relationship: null }),
    ).not.toThrow()
    expect(() =>
      ModelValidation.validateUpdate(fields, {
        $set: { relationship: { order: 'desc' } },
      }),
    ).toThrow(/relationship\.table\._id/)
  })

  it('runs the definition validate over the present value, on insert and on $set', () => {
    const fields: Record<string, FieldSpec> = {
      category: {
        kind: 'array',
        of: { kind: 'mixed' },
        default: null,
        validate: (value): string | null => {
          if (Array.isArray(value) && value.every((item) => 'id' in item))
            return null
          return 'children deve ser um array de objetos com estrutura {id, label, children}'
        },
      },
    }
    expect(() =>
      ModelValidation.validateDocument(fields, {
        category: [{ label: 'sem id' }],
      }),
    ).toThrow(/children deve ser/)
    expect(() =>
      ModelValidation.validateUpdate(fields, {
        $set: { category: [{ label: 'sem id' }] },
      }),
    ).toThrow(/children deve ser/)
    expect(() =>
      ModelValidation.validateDocument(fields, { category: [{ id: 'a' }] }),
    ).not.toThrow()
    expect(() =>
      ModelValidation.validateDocument(fields, { category: null }),
    ).not.toThrow()
  })
})

describe('validateUpdate', () => {
  it('checks $set through the path, dotted included', () => {
    expect(() =>
      ModelValidation.validateUpdate(FIELDS, { $set: { status: 'INACTIVE' } }),
    ).not.toThrow()
    expect(() =>
      ModelValidation.validateUpdate(FIELDS, { $set: { status: 'X' } }),
    ).toThrow(/status/)
    expect(() =>
      ModelValidation.validateUpdate(FIELDS, {
        $set: { 'members.0.role': 'BOSS' },
      }),
    ).toThrow(/members\.0\.role/)
  })

  it('refuses deleting or nulling a required field', () => {
    expect(() =>
      ModelValidation.validateUpdate(FIELDS, { $set: { name: null } }),
    ).toThrow(/http\.model_required name/)
    expect(() =>
      ModelValidation.validateUpdate(FIELDS, { $unset: { name: '' } }),
    ).toThrow(/http\.model_required name/)
  })

  it('checks the $push and $addToSet item through the of', () => {
    expect(() =>
      ModelValidation.validateUpdate(FIELDS, { $push: { actions: 'VIEW' } }),
    ).not.toThrow()
    expect(() =>
      ModelValidation.validateUpdate(FIELDS, {
        $addToSet: { actions: { $each: ['DROP'] } },
      }),
    ).toThrow(/actions/)
  })
})

describe('applyDefaults — what Mongoose gave without asking', () => {
  it('a list without a default is born empty', () => {
    const doc: Document = { name: 'x' }
    expect(ModelCast.applyDefaults(FIELDS, doc).tags).toEqual([])
  })

  it('a list declared as a value comes out cloned: one document does not mutate the default of the other', () => {
    const fields: Record<string, FieldSpec> = {
      tags: { kind: 'array', of: { kind: 'string' }, default: [] },
      meta: { kind: 'object', fields: {}, default: { a: 1 } },
    }
    const empty: Document = {}
    const first = ModelCast.applyDefaults(fields, empty)
    first.tags.push('x')
    first.meta.a = 2
    const second = ModelCast.applyDefaults(fields, empty)
    expect(second.tags).toEqual([])
    expect(second.meta).toEqual({ a: 1 })
  })

  it('a nested object is born with the inner defaults; empty it is not born', () => {
    const doc: Document = { name: 'x' }
    const out = ModelCast.applyDefaults(FIELDS, doc)
    expect(out.counters).toEqual({ processed: 0, total: 0 })
    expect(out).not.toHaveProperty('meta')
  })
})
