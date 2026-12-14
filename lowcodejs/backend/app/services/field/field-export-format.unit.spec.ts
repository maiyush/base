import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import type {
  GroupConfiguration,
  Row,
  RowFormattableValue,
} from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import FieldService from '#services/field/field.service'
import { fromContainer } from '#tests/di-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'

/**
 * The records CSV came out with the option id, the category node id, the
 * reaction and rating ObjectId, and the date in ISO UTC. The import stored the
 * raw label. Both sides now speak what the screen shows.
 */
// The real graph, through the same production registry (`di-registry`).
const field = fromContainer<FieldService>(FieldService)

/** Populated items (reaction, rating, group item) as the formatter receives them. */
function populated(...items: Array<Partial<Row>>): RowFormattableValue {
  return items.map((item) => makeRow(item))
}

const STATUS = FieldFactory.makeField({
  type: FIELD_TYPE.DROPDOWN,
  dropdown: [
    { id: 'opt-1', label: 'Aberto' },
    { id: 'opt-2', label: 'Fechado' },
  ],
})

const CATEGORY = FieldFactory.makeField({
  type: FIELD_TYPE.CATEGORY,
  category: [
    {
      id: '1',
      label: 'Periféricos',
      children: [{ id: '889864', label: 'Mouse', children: [] }],
    },
  ],
})

describe('field > formatForExport', () => {
  it('dropdown comes out with the label', () => {
    expect(field().formatForExport(['opt-1', 'opt-2'], STATUS)).toBe(
      'Aberto; Fechado',
    )
  })

  it('category comes out with the label path', () => {
    expect(field().formatForExport(['889864'], CATEGORY)).toBe(
      'Periféricos > Mouse',
    )
  })

  it('date in the field format; with time, in the instance time zone', () => {
    const date = FieldFactory.makeField({
      type: FIELD_TYPE.DATE,
      format: FIELD_FORMAT.DD_MM_YYYY,
    })
    expect(field().formatForExport('2026-10-20T03:00:00.000Z', date)).toBe(
      '20/10/2026',
    )
    const withTime = FieldFactory.makeField({
      type: FIELD_TYPE.DATE,
      format: FIELD_FORMAT.DD_MM_YYYY_HH_MM_SS,
    })
    expect(field().formatForExport('2026-10-20T17:30:00.000Z', withTime)).toBe(
      '20/10/2026 14:30:00',
    )
  })

  it('date-only field comes out by the UTC day, whatever the stored time', () => {
    const date = FieldFactory.makeField({
      type: FIELD_TYPE.DATE,
      format: FIELD_FORMAT.DD_MM_YYYY,
    })
    // UTC midnight (the old wizard), Brasilia's and today's noon.
    for (const stored of [
      '2026-10-05T00:00:00.000Z',
      '2026-10-05T03:00:00.000Z',
      '2026-10-05T12:00:00.000Z',
    ]) {
      expect(field().formatForExport(stored, date)).toBe('05/10/2026')
    }
  })

  it('date with time comes out in the exporter time zone', () => {
    const createdAt = FieldFactory.makeField({ type: FIELD_TYPE.CREATED_AT })
    // 06/10 03:18Z: 00:18 in Sao Paulo, 22:18 of day 05 in UTC-5.
    expect(
      field().formatForExport('2026-10-06T03:18:01.000Z', createdAt, {
        timeZone: 'America/Eirunepe',
      }),
    ).toBe('05/10/2026 22:18:01')
    expect(field().formatForExport('2026-10-06T03:18:01.000Z', createdAt)).toBe(
      '06/10/2026 00:18:01',
    )
  })

  it('reaction counts by type, rating takes the average', () => {
    const reaction = FieldFactory.makeField({ type: FIELD_TYPE.REACTION })
    expect(
      field().formatForExport(
        populated(
          { _id: 'a', type: 'LIKE' },
          { _id: 'b', type: 'LIKE' },
          { _id: 'c', type: 'UNLIKE' },
        ),
        reaction,
      ),
    ).toBe('Curtir: 2; Não curtir: 1')

    const evaluation = FieldFactory.makeField({ type: FIELD_TYPE.EVALUATION })
    expect(
      field().formatForExport(
        populated({ _id: 'a', value: '4' }, { _id: 'b', value: '5' }),
        evaluation,
      ),
    ).toBe('4,5 (2 avaliações)')
  })

  it('field group comes out with the subfields', () => {
    const group = FieldFactory.makeField({
      type: FIELD_TYPE.FIELD_GROUP,
      group: { slug: 'itens' },
    })
    const groups: GroupConfiguration[] = [
      {
        slug: 'itens',
        name: 'Itens',
        fields: [
          FieldFactory.makeField({
            slug: 'produto',
            name: 'Produto',
            type: FIELD_TYPE.TEXT_SHORT,
          }),
          FieldFactory.makeField({
            // `status` is a native row key; the subfield uses another slug.
            slug: 'situacao',
            name: 'Status',
            type: STATUS.type,
            dropdown: STATUS.dropdown,
          }),
        ],
        _schema: {},
      },
    ]
    expect(
      field().formatForExport(
        populated({ _id: 'x', produto: 'Teclado', situacao: ['opt-1'] }),
        group,
        { groups },
      ),
    ).toBe('Produto: Teclado, Status: Aberto')
  })

  it('decimal comes out with a comma, as the screen shows and the import reads', () => {
    const decimal = FieldFactory.makeField({
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.DECIMAL,
    })
    expect(field().formatForExport('1234.5', decimal)).toBe('1234,5')
    expect(field().formatForExport('10', decimal)).toBe('10')
    expect(
      field().coerce(field().formatForExport('1234.5', decimal), decimal),
    ).toBe('1234.5')
  })

  it('cpf, cnpj and phone stored as digits come out masked', () => {
    const cpf = FieldFactory.makeField({
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.CPF,
    })
    const cnpj = FieldFactory.makeField({
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.CNPJ,
    })
    const phone = FieldFactory.makeField({
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.PHONE,
    })
    expect(field().formatForExport('52998224725', cpf)).toBe('529.982.247-25')
    expect(field().formatForExport('11222333000181', cnpj)).toBe(
      '11.222.333/0001-81',
    )
    expect(field().formatForExport('11934567890', phone)).toBe(
      '(11) 93456-7890',
    )
    // A legacy value outside the format comes out as it came.
    expect(field().formatForExport('abc', cpf)).toBe('abc')
  })

  it('long text keeps the line break', () => {
    const long = FieldFactory.makeField({ type: FIELD_TYPE.TEXT_LONG })
    expect(field().formatForExport('linha 1\nlinha 2', long)).toBe(
      'linha 1\nlinha 2',
    )
  })
})

describe('field > spreadsheet option coerce', () => {
  it('dropdown and category store the id, by case-insensitive label', () => {
    expect(field().coerce('aberto', STATUS)).toEqual(['opt-1'])
    expect(field().coerce('Mouse', CATEGORY)).toEqual(['889864'])
  })

  it('category accepts the path the export writes', () => {
    // The exported CSV has to come back: "Periféricos > Mouse" was refused.
    expect(field().coerce('Periféricos > Mouse', CATEGORY)).toEqual(['889864'])
    expect(field().coerce('periféricos>mouse', CATEGORY)).toEqual(['889864'])
    const exported = field().formatForExport(['889864'], CATEGORY)
    expect(field().coerce(exported, CATEGORY)).toEqual(['889864'])
  })

  it('an unknown label stays raw for the validation to refuse', () => {
    expect(field().coerce('Inexistente', STATUS)).toEqual(['Inexistente'])
  })
})
