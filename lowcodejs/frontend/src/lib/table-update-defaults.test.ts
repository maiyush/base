import { describe, expect, it } from 'vitest'

import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

import { FIELD_TYPE } from './entity'
import { buildUpdateRowDefaultValues } from './table'
import { makeField, makeRow } from './test-factories'

/**
 * Editing a row loads the stored values into the form. DROPDOWN was folded into
 * the DATE branch (only a string survives), so the stored options came in as ''
 * and the form showed the field empty: saving wiped them, and the multiple
 * dropdown turned '' into [] on mount, marking an untouched form as changed.
 */

function dropdown(slug: string, multiple: boolean): WorkspaceFieldShowResponse {
  return makeField({ slug, type: FIELD_TYPE.DROPDOWN, multiple })
}

describe('buildUpdateRowDefaultValues (dropdown)', () => {
  it('loads the stored options of a multiple dropdown', () => {
    const row = makeRow({ tags: ['urgente', 'interno'] })
    expect(
      buildUpdateRowDefaultValues(row, [dropdown('tags', true)]),
    ).toMatchObject({ tags: ['urgente', 'interno'] })
  })

  it('loads the stored option of a single dropdown', () => {
    const row = makeRow({ situacao: ['aberto'] })
    expect(
      buildUpdateRowDefaultValues(row, [dropdown('situacao', false)]),
    ).toMatchObject({ situacao: ['aberto'] })
  })

  it('an empty dropdown starts as an empty list', () => {
    expect(
      buildUpdateRowDefaultValues(makeRow({}), [dropdown('tags', true)]),
    ).toMatchObject({ tags: [] })
  })
})
