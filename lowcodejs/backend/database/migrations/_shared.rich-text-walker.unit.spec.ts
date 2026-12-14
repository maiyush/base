import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import type { GroupConfiguration } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'

import { RichTextWalker } from './_shared.rich-text-walker'

const rich = (slug: string): ReturnType<typeof FieldFactory.makeField> =>
  FieldFactory.makeField({
    slug,
    type: FIELD_TYPE.TEXT_LONG,
    format: FIELD_FORMAT.RICH_TEXT,
  })

const body = rich('corpo')
const plain = FieldFactory.makeField({
  slug: 'resumo',
  type: FIELD_TYPE.TEXT_LONG,
})
const notes = FieldFactory.makeField({
  slug: 'notas',
  type: FIELD_TYPE.FIELD_GROUP,
  group: { slug: 'notas-grupo' },
})
const group: GroupConfiguration = {
  slug: 'notas-grupo',
  name: 'Notas',
  fields: [rich('texto'), plain],
  _schema: {},
}

const plan = RichTextWalker.rowPlan({
  fields: [body, plain, notes],
  groups: [group],
})

/** Uppercases, or `null` when already uppercase: a stand-in for the conversion. */
const upper = (value: string): string | null => {
  const next = value.toUpperCase()
  if (next === value) return null
  return next
}

describe('RichTextWalker.rowPlan', () => {
  it('takes the rich fields of the root and of each group, by the group field slug', () => {
    expect(plan).toEqual({
      root: ['corpo'],
      groups: [{ slug: 'notas', fields: ['texto'] }],
    })
  })
})

describe('RichTextWalker.rewriteRow', () => {
  it('rewrites the root and the group items, and leaves the rest', () => {
    const set = RichTextWalker.rewriteRow(
      {
        corpo: 'a',
        resumo: 'b',
        notas: [{ texto: 'c', resumo: 'd' }, { texto: 'E' }, null],
      },
      plan,
      upper,
    )

    expect(set).toEqual({
      corpo: 'A',
      notas: [{ texto: 'C', resumo: 'd' }, { texto: 'E' }, null],
    })
  })

  it('returns null when nothing changes, so the row stays out of the write', () => {
    expect(
      RichTextWalker.rewriteRow(
        { corpo: 'A', notas: [{ texto: 'B' }] },
        plan,
        upper,
      ),
    ).toBeNull()
    expect(
      RichTextWalker.rewriteRow({ corpo: null, notas: 'x' }, plan, upper),
    ).toBeNull()
  })
})
