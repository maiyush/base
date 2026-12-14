import { describe, expect, it } from 'vitest'

import { FIELD_TYPE } from '#/lib/entity'
import { makeField, makeTable } from '#/lib/test-factories'
import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

import { getBulkEditableFields } from './bulk-edit-field-dialog'

/**
 * F9-08: mass editing listed every editable field of the right type, even
 * the one the form hides from the user. A field hidden on the form is not
 * writable by them (the server discards it), and the screen offered to edit what they
 * do not even see.
 */
describe('getBulkEditableFields', () => {
  const visible = makeField({
    _id: 'visivel',
    slug: 'visivel',
    type: FIELD_TYPE.TEXT_SHORT,
  })
  const hidden = makeField({
    _id: 'oculto',
    slug: 'oculto',
    type: FIELD_TYPE.TEXT_SHORT,
  })
  const table = makeTable({ fields: [visible, hidden] })

  it('leaves out the field hidden on the form', () => {
    const isFieldVisible = (
      field: WorkspaceFieldShowResponse,
      context: string,
    ): boolean => context === 'form' && field.slug !== 'oculto'

    const fields = getBulkEditableFields(table, isFieldVisible)

    expect(fields.map((field) => field.slug)).toEqual(['visivel'])
  })
})
