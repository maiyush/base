/// <reference types="vite/client" />
import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import type {
  Field,
  FieldConfigurationRelationship,
  GroupConfiguration,
  RowPayload,
  ValueOf,
} from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import RowPayloadValidatorService from '#services/row-payload-validator/row-payload-validator.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * The server-side row payload contract.
 *
 * The requiredness of a **list** field does not exist in `_schema`: the
 * `required` of a `[...]` path was satisfied by `[]`, and the client sends `[]`
 * precisely for an empty field. What enforces it is this validator, and that is why a hole
 * here is mute -- the row saves without the field and nobody complains.
 *
 * Synchronous and without a database: the rules that query Mongo (is-unique,
 * email-exists) live in `FieldValidationService`, which runs afterwards.
 */

// The real graph, through the same production registry (`di-registry`).
const validator = fromContainer<RowPayloadValidatorService>(
  RowPayloadValidatorService,
)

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
    native: false,
    ...extra,
  })
}

const CUSTOMER_TABLE = '66aa00000000000000000001'
const oid = (sufixo: string): string => `66aa000000000000000000${sufixo}`

/** The `source` side of a 1:N for the client, with the multiple mirror. */
function relationToCustomer(
  extra: Partial<FieldConfigurationRelationship> = {},
): FieldConfigurationRelationship {
  return {
    table: { _id: CUSTOMER_TABLE, slug: 'clientes' },
    field: { _id: 'rotulo', slug: 'rotulo' },
    order: 'asc',
    side: 'source',
    mirror: { multiple: true, visible: true },
    ...extra,
  }
}

const GROUPS: GroupConfiguration[] = [
  {
    slug: 'endereco',
    name: 'Endereço',
    _schema: {},
    fields: [
      field('logradouro', FIELD_TYPE.TEXT_SHORT),
      field('numero', FIELD_TYPE.TEXT_SHORT),
    ],
  },
]

const FIELDS: Field[] = [
  field('titulo', FIELD_TYPE.TEXT_SHORT, { required: true }),
  // DROPDOWN checks the option: the payload value has to exist.
  field('prioridade', FIELD_TYPE.DROPDOWN, {
    dropdown: [{ id: 'alta', label: 'Alta' }],
  }),
  field('anexos', FIELD_TYPE.FILE),
  field('data_entrega', FIELD_TYPE.DATE, { required: true }),
  field('responsavel', FIELD_TYPE.USER),
  field('cliente', FIELD_TYPE.RELATIONSHIP, {
    required: true,
    multiple: false,
    relationship: relationToCustomer(),
  }),
  field('endereco', FIELD_TYPE.FIELD_GROUP, {
    group: { _id: '66bb00000000000000000001', slug: 'endereco' },
  }),
  field('creator', FIELD_TYPE.CREATOR, { native: true }),
  field('status', FIELD_TYPE.STATUS, { native: true }),
]

/** The payload as the client actually builds it (`mountRowValue`). */
function validPayload(): RowPayload {
  return {
    titulo: 'Pedido de compra 001',
    prioridade: ['alta'],
    anexos: [oid('c1'), oid('c2')],
    data_entrega: '2026-09-15T00:00:00.000Z',
    responsavel: [oid('d1')],
    cliente: [oid('10')],
    endereco: [{ logradouro: 'Rua X', numero: '100' }],
  }
}

describe('row-payload > the payload the client builds', () => {
  it('passes whole', async () => {
    expect(
      await validator().validate(validPayload(), FIELDS, GROUPS),
    ).toBeNull()
  })

  it('a relationship comes as a list of ids, not a raw id', async () => {
    const payload = validPayload()
    payload.cliente = oid('10')

    expect(await validator().validate(payload, FIELDS, GROUPS)).toEqual({
      cliente: 'Deve ser uma lista',
    })
  })

  it('a group comes as a list of items, not a loose object', async () => {
    const payload = validPayload()
    // Outside the type on purpose: it is the loose object the validator refuses. It goes in
    // at runtime, without lying about the payload type.
    Reflect.set(payload, 'endereco', { logradouro: 'Rua X' })

    expect(await validator().validate(payload, FIELDS, GROUPS)).toEqual({
      endereco: 'Deve ser uma lista de objetos',
    })
  })

  it('a native coming from the client is refused: the server fills them', async () => {
    const payload = validPayload()
    payload.creator = [oid('d1')]
    payload.status = ['published']

    // This test asserted the opposite — that a native passed without being checked —
    // and was left behind when `fix(row): recusa chave nativa e path de
    // subdocumento no payload` closed the hole: the validator walked the declared
    // fields and never looked at the payload keys, so `creator`,
    // `trashedAt` and `sharedRowSlug` reached the `$set` coming from the client.
    //
    // The three internal paths that build natives on purpose (spreadsheet
    // import, CSV import and file batch) declare what they fill in
    // `allowNative`, and that is why they keep passing.
    expect(await validator().validate(payload, FIELDS, GROUPS)).toEqual({
      creator: 'Campo preenchido pela plataforma; não pode ser enviado',
      status: 'Campo preenchido pela plataforma; não pode ser enviado',
    })
  })
})

describe('row-payload > obrigatoriedade', () => {
  it('relacionamento obrigatorio ausente reprova', async () => {
    const payload = validPayload()
    delete payload.cliente

    expect(await validator().validate(payload, FIELDS, GROUPS)).toEqual({
      cliente: 'Este campo é obrigatório',
    })
  })

  // `[]` is how the client sends an empty list field: it has to fail the same way.
  it('a required relationship with an empty list fails', async () => {
    const payload = validPayload()
    payload.cliente = []

    expect(await validator().validate(payload, FIELDS, GROUPS)).toEqual({
      cliente: 'Este campo é obrigatório',
    })
  })

  it('an empty list fails on the seven list types', async () => {
    const obrigatorios: Field[] = [
      field('prioridade', FIELD_TYPE.DROPDOWN, {
        required: true,
        dropdown: [{ id: 'alta', label: 'Alta' }],
      }),
      field('categorias', FIELD_TYPE.CATEGORY, { required: true }),
      field('anexos', FIELD_TYPE.FILE, { required: true }),
      field('responsavel', FIELD_TYPE.USER, { required: true }),
      field('equipe', FIELD_TYPE.USER_GROUP, { required: true }),
      field('endereco', FIELD_TYPE.FIELD_GROUP, {
        required: true,
        group: { _id: '66bb00000000000000000001', slug: 'endereco' },
      }),
      field('cliente', FIELD_TYPE.RELATIONSHIP, {
        required: true,
        multiple: false,
        relationship: relationToCustomer(),
      }),
    ]
    const vazio: RowPayload = {
      prioridade: [],
      categorias: [],
      anexos: [],
      responsavel: [],
      equipe: [],
      endereco: [],
      cliente: [],
    }

    const failures = await validator().validate(vazio, obrigatorios, GROUPS)

    expect(Object.keys(failures ?? {}).sort()).toEqual([
      'anexos',
      'categorias',
      'cliente',
      'endereco',
      'equipe',
      'prioridade',
      'responsavel',
    ])
  })

  // N:N managed by the repeater: the links are born in `/links`, after the row.
  it('N:N with formMode manage is exempt from required', async () => {
    const geridos: Field[] = FIELDS.map((atual) => {
      if (atual.slug !== 'cliente') return atual
      return field('cliente', FIELD_TYPE.RELATIONSHIP, {
        required: true,
        multiple: true,
        relationship: relationToCustomer({ formMode: 'manage' }),
      })
    })

    const payload = validPayload()
    delete payload.cliente

    expect(await validator().validate(payload, geridos, GROUPS)).toBeNull()
  })

  // The validation loop walked the FIELDS, so a key no field
  // declares was never looked at. Added to the body `z.record(z.string(), z.unknown())` and to the
  // `RowStore` `strict` (which accepts every native path it injects), a
  // `{"creator": "<id da vitima>"}` in the PUT transferred the record ownership.
  it('a native coming from the client fails', async () => {
    const payload = validPayload()
    payload.creator = oid('99')
    payload.trashedAt = null
    payload.sharedRowSlug = 'pedido-001'

    expect(await validator().validate(payload, FIELDS, GROUPS)).toEqual({
      creator: 'Campo preenchido pela plataforma; não pode ser enviado',
      trashedAt: 'Campo preenchido pela plataforma; não pode ser enviado',
      sharedRowSlug: 'Campo preenchido pela plataforma; não pode ser enviado',
    })
  })

  // The internal paths (spreadsheet import, CSV import and file batch) build
  // the payload with natives on purpose: they go through the door, and only through it.
  it('allowNative only allows what the path declared', async () => {
    const payload = validPayload()
    payload.creator = oid('99')

    expect(
      await validator().validate(payload, FIELDS, GROUPS, {
        allowNative: ['creator'],
      }),
    ).toBeNull()

    payload.updater = oid('99')

    expect(
      await validator().validate(payload, FIELDS, GROUPS, {
        allowNative: ['creator'],
      }),
    ).toEqual({
      updater: 'Campo preenchido pela plataforma; não pode ser enviado',
    })
  })

  // `.` is a subdocument path and `$` is an operator: neither of them passes
  // Slug.PATTERN, so such a key is never a field slug.
  it('a key with a dot or a dollar sign fails', async () => {
    const payload = validPayload()
    payload['endereco.0.logradouro'] = 'Rua Y'
    payload['$where'] = '1'

    expect(await validator().validate(payload, FIELDS, GROUPS)).toEqual({
      'endereco.0.logradouro': 'Chave inválida',
      $where: 'Chave inválida',
    })
  })

  it('skipMissing ignores the absent field, but not the one sent empty', async () => {
    const withoutCustomer = validPayload()
    delete withoutCustomer.cliente
    expect(
      await validator().validate(withoutCustomer, FIELDS, GROUPS, {
        skipMissing: true,
      }),
    ).toBeNull()

    const emptyCustomer = validPayload()
    emptyCustomer.cliente = []
    expect(
      await validator().validate(emptyCustomer, FIELDS, GROUPS, {
        skipMissing: true,
      }),
    ).toEqual({ cliente: 'Este campo é obrigatório' })
  })
})

describe('RowPayloadValidator: message language', () => {
  it('writes the error in the requested language, pt-BR without a language', async () => {
    const fields = [field('nome', FIELD_TYPE.TEXT_SHORT, { required: true })]

    expect(await validator().validate({}, fields)).toEqual({
      nome: 'Este campo é obrigatório',
    })
    expect(
      await validator().validate({}, fields, [], { locale: 'en' }),
    ).toEqual({
      nome: 'This field is required',
    })
    expect(
      await validator().validate({}, fields, [], { locale: 'es' }),
    ).toEqual({
      nome: 'Este campo es obligatorio',
    })
  })

  it('the document rule comes out through the shared sentence in the language', async () => {
    const fields = [
      field('cpf', FIELD_TYPE.TEXT_SHORT, { format: FIELD_FORMAT.CPF }),
    ]
    const english = await validator().validate({ cpf: '123' }, fields, [], {
      locale: 'en',
    })

    expect(english?.['cpf']).toMatch(/CPF/)
    expect(english?.['cpf']).not.toBe(
      (await validator().validate({ cpf: '123' }, fields))?.['cpf'],
    )
  })

  it('refuses a rich text link outside http, https and mailto, in the language (frontend.md §8)', async () => {
    const fields = [
      field('texto', FIELD_TYPE.TEXT_LONG, { format: FIELD_FORMAT.RICH_TEXT }),
    ]
    const linked = (href: string): string =>
      JSON.stringify({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'x',
                marks: [{ type: 'link', attrs: { href } }],
              },
            ],
          },
        ],
      })

    const unsafe = await validator().validate(
      { texto: linked('data:text/html,x') },
      fields,
      [],
      { locale: 'en' },
    )
    const safe = await validator().validate(
      { texto: linked('https://a.test') },
      fields,
    )

    expect(unsafe?.['texto']).toBe(
      'The text has a link that is not http, https or mailto',
    )
    expect(safe).toBeNull()
  })
})
