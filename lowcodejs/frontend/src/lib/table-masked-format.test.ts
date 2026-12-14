import { describe, expect, it } from 'vitest'

import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

import { FIELD_FORMAT, FIELD_TYPE } from './entity'
import { buildRowPayload } from './table'
import { makeField } from './test-factories'

/**
 * CPF, CNPJ and phone store only the digits (6.106). The input shows the mask;
 * the form sends the value without it, as the backend stores it (the format
 * check is in `row-form-schema.test.ts`).
 */
function textField(
  slug: string,
  format: WorkspaceFieldShowResponse['format'],
): WorkspaceFieldShowResponse {
  return makeField({
    slug,
    name: slug,
    type: FIELD_TYPE.TEXT_SHORT,
    format,
    required: false,
    multiple: false,
  })
}

const cpf = textField('cpf', FIELD_FORMAT.CPF)
const phone = textField('phone', FIELD_FORMAT.PHONE)

describe('masked format', () => {
  it('the payload goes out with digits only', () => {
    expect(
      buildRowPayload({ cpf: '529.982.247-25', phone: '(11) 93456-7890' }, [
        cpf,
        phone,
      ]),
    ).toEqual({ cpf: '52998224725', phone: '11934567890' })
  })
})
