import { describe, expect, it } from 'vitest'

import { FIELD_TYPE } from '#/lib/entity'
import { makeField } from '#/lib/test-factories'

import { isFieldEditable } from './-field'

describe('isFieldEditable', () => {
  it('opens the edit of a plain field', () => {
    expect(isFieldEditable(makeField())).toBe(true)
  })

  it('keeps a trashed field read only', () => {
    expect(isFieldEditable(makeField({ trashed: true }))).toBe(false)
  })

  it('keeps a locked field read only, except native and dropdown', () => {
    expect(isFieldEditable(makeField({ locked: true }))).toBe(false)
    expect(isFieldEditable(makeField({ locked: true, native: true }))).toBe(
      true,
    )
    expect(
      isFieldEditable(makeField({ locked: true, type: FIELD_TYPE.DROPDOWN })),
    ).toBe(true)
  })
})
