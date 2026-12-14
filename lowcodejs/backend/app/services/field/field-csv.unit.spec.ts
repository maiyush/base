import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import type { Field, GroupConfiguration, Row } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import FieldService from '#services/field/field.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * The CSV goes out as the screen shows and comes back as the screen writes. The export carried the
 * option id, the rating ObjectId and the date in UTC; the import stored the raw
 * label (which the list showed empty) and read `20/10/2026` in UTC, and in a negative
 * time zone the date appeared one day earlier.
 */
describe('FieldService in the CSV', () => {
  // The real graph, through the same production registry (`di-registry`).
  const service = fromContainer<FieldService>(FieldService)

  /** A document read from a row, without the natives the test does not use. */
  function doc(value: Record<string, unknown>): Row {
    return Object.assign(Object.create(null), value)
  }

  function field(partial: Partial<Field>): Field {
    return FieldFactory.makeField({ name: 'Campo', slug: 'campo', ...partial })
  }

  const status = field({
    name: 'Status',
    type: FIELD_TYPE.DROPDOWN,
    dropdown: [
      { id: 'uuid-aberto', label: 'Aberto' },
      { id: 'uuid-fechado', label: 'Fechado' },
    ],
  })

  const categoria = field({
    name: 'Categoria',
    type: FIELD_TYPE.CATEGORY,
    category: [
      {
        id: '1',
        label: 'Periféricos',
        children: [{ id: '889864', label: 'Mouse', children: [] }],
      },
    ],
  })

  const data = field({
    name: 'Data',
    type: FIELD_TYPE.DATE,
    format: FIELD_FORMAT.DD_MM_YYYY,
  })

  describe('format', () => {
    it('dropdown and category come out by label', () => {
      expect(service().format(['uuid-aberto'], { field: status })).toBe(
        'Aberto',
      )
      expect(service().format(['889864'], { field: categoria })).toBe(
        'Periféricos > Mouse',
      )
    })

    it('day-only date comes out in the field mask, by the UTC day in any time zone', () => {
      const value = '2026-10-20T03:00:00.000Z'
      expect(
        service().format(value, { field: data, timeZone: 'America/Sao_Paulo' }),
      ).toBe('20/10/2026')
      expect(service().format(value, { field: data, timeZone: 'UTC' })).toBe(
        '20/10/2026',
      )
      // A date-only field does not convert time zone: it is the day the screen shows.
      expect(
        service().format(value, { field: data, timeZone: 'America/Bogota' }),
      ).toBe('20/10/2026')
    })

    it('rating and reaction come out as a summary, not as ObjectId', () => {
      const evaluation = field({ type: FIELD_TYPE.EVALUATION })
      expect(
        service().format(
          [doc({ _id: 'a', value: 4 }), doc({ _id: 'b', value: 5 })],
          { field: evaluation },
        ),
      ).toBe('4,5 (2 avaliações)')

      const reaction = field({ type: FIELD_TYPE.REACTION })
      expect(
        service().format(
          [
            doc({ _id: 'a', type: 'LIKE' }),
            doc({ _id: 'b', type: 'LIKE' }),
            doc({ _id: 'c', type: 'UNLIKE' }),
          ],
          { field: reaction },
        ),
      ).toBe('Curtir: 2; Não curtir: 1')
    })

    it('relationship comes out by the display field; system group in pt-BR', () => {
      const customer = field({
        type: FIELD_TYPE.RELATIONSHIP,
        relationship: Object.assign(Object.create(null), {
          field: { _id: 'f', slug: 'razao-social' },
        }),
      })
      expect(
        service().format([doc({ _id: 'x', 'razao-social': 'ACME' })], {
          field: customer,
        }),
      ).toBe('ACME')

      const group = field({ type: FIELD_TYPE.USER_GROUP })
      expect(
        service().format(
          [doc({ _id: 'g', name: 'Manager', slug: 'MANAGER' })],
          {
            field: group,
          },
        ),
      ).toBe('Gerente')

      // The slug is stored lowercase; indexing the label by the raw slug never matched.
      expect(
        service().format(
          [doc({ _id: 'g', name: 'Manager', slug: 'manager' })],
          { field: group },
        ),
      ).toBe('Gerente')
    })

    it('field group comes out with the name of each subfield', () => {
      const itens = field({
        type: FIELD_TYPE.FIELD_GROUP,
        group: { slug: 'itens' },
      })
      const groups: GroupConfiguration[] = [
        {
          slug: 'itens',
          name: 'Itens',
          fields: [
            field({
              name: 'Produto',
              slug: 'produto',
              type: FIELD_TYPE.TEXT_SHORT,
            }),
          ],
          _schema: {},
        },
      ]
      expect(
        service().format([doc({ _id: 'i', produto: 'Teclado' })], {
          field: itens,
          groups,
        }),
      ).toBe('Produto: Teclado')
    })

    it('long text keeps the line break', () => {
      const text = field({ type: FIELD_TYPE.TEXT_LONG })
      expect(
        service().format('<p>linha 1</p><p>linha 2</p>', { field: text }),
      ).toBe('linha 1\nlinha 2')
    })
  })
})
