import { describe, expect, it } from 'vitest'

import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

import { FIELD_TYPE } from './entity'
import { buildCreateRowDefaultValues, mountRowValue } from './table'
import { makeField } from './test-factories'

/**
 * Clearing a text field on edit must store `null`. `mountRowValue`
 * swapped '' for `defaultValue`, and the erased value came back on save.
 */

// Minimal fixture: only what the builder reads.
function textField(defaultValue: string | null): WorkspaceFieldShowResponse {
  return makeField({
    slug: 'titulo',
    type: FIELD_TYPE.TEXT_SHORT,
    multiple: false,
    defaultValue,
  })
}

describe('mountRowValue (text)', () => {
  it('an emptied field goes as null, even with a default value', () => {
    expect(mountRowValue('', textField('Padrao'))).toBeNull()
  })

  it('a typed value goes as text', () => {
    expect(mountRowValue('Novo', textField('Padrao'))).toBe('Novo')
  })

  it('the default still comes in through the create form', () => {
    expect(buildCreateRowDefaultValues([textField('Padrao')])).toMatchObject({
      titulo: 'Padrao',
    })
  })
})
