import { FIELD_FORMAT, FIELD_TYPE, FIELD_VALIDATION } from '@lowcodejs/shared'
import type { RowPayload } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import RowPayloadValidatorService from '#services/row-payload-validator/row-payload-validator.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * Payload value semantics: what the 2026-10-05 audit found with a
 * pt-BR decimal and a CPF with a wrong check digit. The CPF/CNPJ digit
 * lives in cpf-cnpj-check-digit.
 */

const DECIMAL = FieldFactory.makeField({
  slug: 'valor',
  type: FIELD_TYPE.TEXT_SHORT,
  format: FIELD_FORMAT.DECIMAL,
})

describe('payload: pt-BR decimal and CPF', () => {
  const validator = fromContainer<RowPayloadValidatorService>(
    RowPayloadValidatorService,
  )

  it('"1.234,56" and "31,50" become decimals with a dot', async () => {
    const payload: RowPayload = { valor: '1.234,56' }
    expect(await validator().validate(payload, [DECIMAL])).toBeNull()
    expect(payload.valor).toBe('1234.56')

    const simples: RowPayload = { valor: '31,50' }
    expect(await validator().validate(simples, [DECIMAL])).toBeNull()
    // Becomes a number: the trailing zero leaves, and the list shows 2 decimal places again.
    expect(simples.valor).toBe('31.5')
  })

  it('a CPF with a wrong digit fails', async () => {
    const cpf = FieldFactory.makeField({
      slug: 'cpf',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.CPF,
    })
    expect(
      await validator().validate({ cpf: '123.456.789-00' }, [cpf]),
    ).toEqual({
      cpf: expect.stringContaining('CPF inválido'),
    })
    expect(
      await validator().validate({ cpf: '123.456.789-09' }, [cpf]),
    ).toBeNull()
  })

  it('CPF, CNPJ and phone store only the digits (6.106)', async () => {
    const cpf = FieldFactory.makeField({
      slug: 'cpf',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.CPF,
    })
    const phone = FieldFactory.makeField({
      slug: 'fone',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.PHONE,
    })
    const doc = FieldFactory.makeField({
      slug: 'doc',
      type: FIELD_TYPE.TEXT_SHORT,
      validations: [{ rule: FIELD_VALIDATION.IS_CNPJ, config: {} }],
    })
    const payload = {
      cpf: '529.982.247-25',
      fone: '(11) 93456-7890',
      doc: '11.222.333/0001-81',
    }

    expect(await validator().validate(payload, [cpf, phone, doc])).toBeNull()
    expect(payload).toEqual({
      cpf: '52998224725',
      fone: '11934567890',
      doc: '11222333000181',
    })
    expect(await validator().validate({ cpf: '52998224725' }, [cpf])).toBeNull()
    expect(await validator().validate({ cpf: '529982247' }, [cpf])).toEqual({
      cpf: expect.stringContaining('Formato de CPF'),
    })
  })
})
