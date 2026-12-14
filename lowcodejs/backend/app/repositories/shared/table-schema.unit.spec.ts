/// <reference types="vite/client" />
import { FIELD_TYPE, TableSchemas } from '@lowcodejs/shared'
import type {
  Field,
  FieldConfigurationRelationship,
  GroupConfiguration,
  ValueOf,
} from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { ModelValidation } from '#repositories/shared/model-validation'
import { RowStore } from '#repositories/shared/row-store'

/**
 * The contract of the generated `_schema`, field by field.
 *
 * It exists because the path shape is what decides the accepted payload format: a
 * single `String` refuses a list, an `[ObjectId]` refuses a raw id, and the difference
 * between OWNS_FK and REVERSE changes from FK-on-the-row-itself to a transient array. None
 * of that shows in the type -- `TableSchema` accepts all three shapes --, so the
 * regression here is silent until a row saves wrong.
 *
 * It starts nothing: the computation is synchronous and pure (`TableSchemas`).
 */

function field(
  slug: string,
  type: ValueOf<typeof FIELD_TYPE>,
  extra: Partial<Field> = {},
): Field {
  return FieldFactory.makeField({
    slug,
    type,
    required: false,
    multiple: false,
    ...extra,
  })
}

/** The RELATIONSHIP configuration the builder derives the storage role from. */
function relationTo(
  tableId: string,
  mirrorMultiple: boolean,
): FieldConfigurationRelationship {
  return {
    table: { _id: tableId, slug: tableId },
    field: { _id: 'rotulo', slug: 'rotulo' },
    order: 'asc',
    relationshipId: null,
    side: 'source',
    mirror: { multiple: mirrorMultiple, visible: true },
  }
}

const CUSTOMER_TABLE = '66aa00000000000000000001'
const ORDER_TABLE = '66aa00000000000000000002'

/** One field of each type, in the order the reference example lists them. */
const FIELDS: Field[] = [
  field('titulo', FIELD_TYPE.TEXT_SHORT, { required: true }),
  field('descricao', FIELD_TYPE.TEXT_LONG),
  field('prioridade', FIELD_TYPE.DROPDOWN),
  field('anexos', FIELD_TYPE.FILE),
  field('data_entrega', FIELD_TYPE.DATE, { required: true }),
  field('categorias', FIELD_TYPE.CATEGORY),
  field('responsavel', FIELD_TYPE.USER),
  field('equipe', FIELD_TYPE.USER_GROUP),
  field('avaliacoes', FIELD_TYPE.EVALUATION),
  field('reacoes', FIELD_TYPE.REACTION),
  field('aviso', FIELD_TYPE.HTML_CONTENT),
  // 1:N with this side on the "1": holds the FK.
  field('cliente', FIELD_TYPE.RELATIONSHIP, {
    required: true,
    multiple: false,
    relationship: relationTo(CUSTOMER_TABLE, true),
  }),
  // 1:N with this side on the "N": reverse, transient array.
  field('pedidos', FIELD_TYPE.RELATIONSHIP, {
    multiple: true,
    relationship: relationTo(ORDER_TABLE, false),
  }),
  field('endereco', FIELD_TYPE.FIELD_GROUP, {
    group: { _id: '66bb00000000000000000001', slug: 'endereco' },
  }),
  field('_id', FIELD_TYPE.IDENTIFIER),
  field('creator', FIELD_TYPE.CREATOR),
  field('updater', FIELD_TYPE.UPDATER),
  field('created_at', FIELD_TYPE.CREATED_AT),
  field('updated_at', FIELD_TYPE.UPDATED_AT),
  field('trashed_at', FIELD_TYPE.TRASHED_AT),
  field('status', FIELD_TYPE.STATUS),
]

const GROUPS: GroupConfiguration[] = []

describe('schema-builder > who goes in and in which order', () => {
  it('skips IDENTIFIER, CREATED_AT, UPDATED_AT and HTML_CONTENT', () => {
    const schema = TableSchemas.of(FIELDS, GROUPS)

    expect(Object.keys(schema)).not.toContain('_id')
    expect(Object.keys(schema)).not.toContain('created_at')
    expect(Object.keys(schema)).not.toContain('updated_at')
    expect(Object.keys(schema)).not.toContain('aviso')
  })

  it('the order of the paths is the order of the fields array', () => {
    const schema = TableSchemas.of(FIELDS, GROUPS)

    expect(Object.keys(schema)).toEqual([
      'titulo',
      'descricao',
      'prioridade',
      'anexos',
      'data_entrega',
      'categorias',
      'responsavel',
      'equipe',
      'avaliacoes',
      'reacoes',
      'cliente',
      'pedidos',
      'endereco',
      'creator',
      'updater',
      'trashed_at',
      'status',
    ])
  })

  // Before, `Object.assign` let the last one win, and a path silently disappeared.
  it('a repeated slug blows up instead of overwriting', () => {
    expect(() =>
      TableSchemas.of([
        field('a', FIELD_TYPE.TEXT_SHORT),
        field('a', FIELD_TYPE.DATE),
      ]),
    ).toThrow(/Slug de campo duplicado/)
  })
})

describe('schema-builder > the shape of each type', () => {
  const schema = TableSchemas.of(FIELDS, GROUPS)

  it('text and date are single, and carry the field required', () => {
    expect(schema.titulo).toEqual({ type: 'String', required: true })
    expect(schema.descricao).toEqual({ type: 'String', required: false })
    expect(schema.data_entrega).toEqual({ type: 'Date', required: true })
  })

  it('dropdown and category are a list of String', () => {
    expect(schema.prioridade).toEqual([{ type: 'String', required: false }])
    expect(schema.categorias).toEqual([{ type: 'String', required: false }])
  })

  it('file, user and group are a list of ObjectId with their own ref', () => {
    expect(schema.anexos).toEqual([
      { type: 'ObjectId', required: false, ref: 'Storage' },
    ])
    expect(schema.responsavel).toEqual([
      { type: 'ObjectId', required: false, ref: 'User' },
    ])
    expect(schema.equipe).toEqual([
      { type: 'ObjectId', required: false, ref: 'UserGroup' },
    ])
  })

  // Both have their own endpoint: the field `required` does not apply to them.
  it('rating and reaction are never required in the schema', () => {
    expect(schema.avaliacoes).toEqual([
      { type: 'ObjectId', required: false, ref: 'Evaluation' },
    ])
    expect(schema.reacoes).toEqual([
      { type: 'ObjectId', required: false, ref: 'Reaction' },
    ])
  })

  it('OWNS_FK is a single FK with ref to the target table', () => {
    expect(schema.cliente).toEqual({
      type: 'ObjectId',
      required: false,
      ref: CUSTOMER_TABLE,
    })
  })

  it('REVERSE is a transient array, not an FK', () => {
    expect(schema.pedidos).toEqual([
      { type: 'ObjectId', required: false, ref: ORDER_TABLE },
    ])
  })

  // There is no non-repeatable group: `buildEmbeddedSchema` always returns an array.
  it('group is always an array of Embedded', () => {
    expect(schema.endereco).toEqual([
      { type: 'Embedded', schema: {}, required: false },
    ])
  })

  it('creator and updater are single ObjectId ref User', () => {
    expect(schema.creator).toEqual({
      type: 'ObjectId',
      required: false,
      ref: 'User',
    })
    expect(schema.updater).toEqual({
      type: 'ObjectId',
      required: false,
      ref: 'User',
    })
  })

  it('status and trashed_at bring the native defaults', () => {
    expect(schema.status).toEqual({
      type: 'String',
      required: false,
      default: 'published',
    })
    expect(schema.trashed_at).toEqual({
      type: 'Date',
      required: false,
      default: null,
    })
  })
})

describe('rowFieldSpecs > the _schema required reaches the row validator', () => {
  it('a required field becomes a required spec, and the write without it fails', () => {
    // Mongoose checked the `_schema` `required` on `create()`/`save()`
    // (and `TableSchemas.draft()` relaxes it for the auto-save because of that). The
    // spec was born without `required`, and the row validator never saw it.
    const specs = RowStore.rowFieldSpecs({
      nome: { type: 'String', required: true },
      tags: [{ type: 'String', required: true }],
      obs: { type: 'String', required: false },
    })
    expect(specs.nome?.required).toBe(true)
    expect(specs.tags?.of?.required).toBe(true)
    expect(specs.obs).toBeDefined()
    expect(specs.obs?.required).toBeUndefined()
    expect(() => ModelValidation.validateDocument(specs, { obs: 'x' })).toThrow(
      /nome/,
    )
    expect(() => ModelValidation.validateDocument(specs, { nome: '' })).toThrow(
      /nome/,
    )
    expect(() =>
      ModelValidation.validateUpdate(specs, { $set: { nome: null } }),
    ).toThrow(/nome/)
    expect(() =>
      ModelValidation.validateDocument(specs, { nome: 'ok', tags: [] }),
    ).not.toThrow()
  })
})
