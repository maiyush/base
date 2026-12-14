import { describe, expect, expectTypeOf, it } from 'vitest'

import { FIELD_FORMAT } from '../enums/field-format.js'
import { FIELD_TYPE } from '../enums/field-type.js'
import { VALUE_OBJECT_MESSAGES, validationOptions } from '../validator.js'
import type { FieldDefinition, FieldValue, FieldValueMap } from './field.js'
import { RowSchemaBuilder } from './row-schema.js'

const FIELDS: ReadonlyArray<FieldDefinition> = [
  {
    slug: 'nome',
    type: FIELD_TYPE.TEXT_SHORT,
    required: true,
    format: null,
    group: [],
  },
  {
    slug: 'cpf',
    type: FIELD_TYPE.TEXT_SHORT,
    required: false,
    format: FIELD_FORMAT.CPF,
    group: [],
  },
  {
    slug: 'nascimento',
    type: FIELD_TYPE.DATE,
    required: false,
    format: FIELD_FORMAT.DD_MM_YYYY,
    group: [],
  },
  {
    slug: 'tags',
    type: FIELD_TYPE.DROPDOWN,
    required: true,
    format: null,
    group: [],
  },
  {
    slug: 'contatos',
    type: FIELD_TYPE.FIELD_GROUP,
    required: false,
    format: null,
    group: [
      {
        slug: 'email',
        type: FIELD_TYPE.TEXT_SHORT,
        required: true,
        format: FIELD_FORMAT.EMAIL,
        group: [],
      },
    ],
  },
  {
    slug: 'criado-por',
    type: FIELD_TYPE.CREATOR,
    required: true,
    format: null,
    group: [],
  },
]

class Probe {
  static readonly validator = RowSchemaBuilder.build(FIELDS)

  /** The fields and messages of a parse that failed; `[]` when it passed. */
  static failures(data: unknown): string[] {
    const result = Probe.validator.safeParse(data, validationOptions('pt-BR'))
    if (result.success) return []
    return result.error.issues.map(
      (issue) => `${issue.path.join('.')}: ${issue.message}`,
    )
  }
}

describe('RowSchemaBuilder', () => {
  it('passes a payload that matches the fields and keeps only what they declare', () => {
    const payload = Probe.validator.parse({
      nome: '  Ana  ',
      cpf: '529.982.247-25',
      nascimento: '1990-05-01',
      tags: ['a'],
      contatos: [{ email: 'ana@exemplo.com' }],
      'criado-por': 'quem-mandou',
      intruso: 'x',
    })

    // `.parse()` removes the mask: the payload comes out with what gets written.
    expect(payload).toEqual({
      nome: 'Ana',
      cpf: '52998224725',
      nascimento: '1990-05-01',
      tags: ['a'],
      contatos: [{ email: 'ana@exemplo.com' }],
    })
  })

  it('leaves out the native fields the server fills', () => {
    const payload = Probe.validator.parse({
      nome: 'Ana',
      tags: ['a'],
    })

    expect(Object.keys(payload)).toEqual(['nome', 'tags'])
  })

  it('requires the required text and refuses an empty required list', () => {
    const failures = Probe.failures({ nome: '', tags: [] })

    expect(failures.map((failure) => failure.split(':')[0])).toEqual([
      'nome',
      'tags',
    ])
  })

  it('checks the TEXT_SHORT format through the value object rule', () => {
    expect(
      Probe.failures({ nome: 'Ana', tags: ['a'], cpf: '123.456.789-00' }),
    ).toEqual([`cpf: ${VALUE_OBJECT_MESSAGES.cpfCheckDigit}`])
  })

  it('takes ALPHA_NUMERIC as free text, the default of a short text field', () => {
    const validator = RowSchemaBuilder.build([
      {
        slug: 'titulo',
        type: FIELD_TYPE.TEXT_SHORT,
        required: true,
        format: FIELD_FORMAT.ALPHA_NUMERIC,
        group: [],
      },
    ])

    expect(validator.parse({ titulo: 'Ana Maria, 2ª via' })).toEqual({
      titulo: 'Ana Maria, 2ª via',
    })
  })

  it('validates each FIELD_GROUP item against the group fields', () => {
    expect(
      Probe.failures({
        nome: 'Ana',
        tags: ['a'],
        contatos: [{ email: 'ana@exemplo' }],
      }),
    ).toEqual([`contatos.0.email: ${VALUE_OBJECT_MESSAGES.emailFormat}`])
  })

  it('refuses a date the Date cannot read', () => {
    const failures = Probe.failures({
      nome: 'Ana',
      tags: ['a'],
      nascimento: 'ontem',
    })

    expect(failures).toEqual([
      'nascimento: Data inválida. Use DD/MM/AAAA (ou AAAA-MM-DD)',
    ])
  })

  it('caps the short text', () => {
    const failures = Probe.failures({
      nome: 'a'.repeat(RowSchemaBuilder.TEXT_MAX_LENGTH.TEXT_SHORT + 1),
      tags: ['a'],
    })

    expect(failures).toHaveLength(1)
  })

  it('types the cell value by the field type', () => {
    expectTypeOf<FieldValueMap['TEXT_SHORT']>().toEqualTypeOf<string>()
    expectTypeOf<FieldValueMap['RELATIONSHIP']>().toEqualTypeOf<Array<string>>()
    expectTypeOf<
      Extract<FieldValue, { type: 'DATE' }>['value']
    >().toEqualTypeOf<string | null>()
    expectTypeOf<ReturnType<typeof Probe.validator.parse>>().not.toBeAny()
  })
})

describe('RowSchemaBuilder: links in rich text', () => {
  const richField: FieldDefinition = {
    slug: 'texto',
    type: FIELD_TYPE.TEXT_LONG,
    required: false,
    format: FIELD_FORMAT.RICH_TEXT,
    group: [],
  }
  const validator = RowSchemaBuilder.build([richField])
  const linked = (href: string) =>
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

  it('accepts http, https and mailto', () => {
    for (const href of ['http://a.test', 'https://a.test', 'mailto:a@b.test']) {
      expect(validator.parse({ texto: linked(href) })).toEqual({
        texto: linked(href),
      })
    }
  })

  it.each(['javascript:alert(1)', 'data:text/html,x', 'tel:+5511999999999'])(
    'refuses %s with the richTextLink rule',
    (href) => {
      const result = validator.safeParse({ texto: linked(href) })

      expect(result.success).toBe(false)
      expect(JSON.stringify(result.error?.issues)).toContain('richTextLink')
    },
  )

  it('does not look at a long text that is not rich text', () => {
    const plain = RowSchemaBuilder.build([
      { ...richField, format: FIELD_FORMAT.PLAIN_TEXT },
    ])

    expect(plain.parse({ texto: '[x](javascript:alert(1))' })).toBeDefined()
  })
})
