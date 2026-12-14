import { describe, expect, it } from 'vitest'

import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

import { FIELD_FORMAT, FIELD_TYPE } from './entity'
import { RowFormSchema } from './row-form-schema'
import type { RowValues } from './table'
import { makeField } from './test-factories'

function textField(
  slug: string,
  format: WorkspaceFieldShowResponse['format'],
  required = false,
): WorkspaceFieldShowResponse {
  return makeField({
    slug,
    name: slug,
    type: FIELD_TYPE.TEXT_SHORT,
    format,
    required,
    multiple: false,
  })
}

const cpf = textField('cpf', FIELD_FORMAT.CPF)
const phone = textField('phone', FIELD_FORMAT.PHONE)
const price = textField('price', FIELD_FORMAT.DECIMAL)
const title = textField('title', null, true)

describe('RowFormSchema.fieldError', () => {
  it('accepts the masked value and the stored digits', () => {
    expect(RowFormSchema.fieldError(cpf, '529.982.247-25')).toBe(undefined)
    expect(RowFormSchema.fieldError(cpf, '52998224725')).toBe(undefined)
    expect(RowFormSchema.fieldError(phone, '(11) 93456-7890')).toBe(undefined)
    expect(RowFormSchema.fieldError(phone, '1134567890')).toBe(undefined)
  })

  it('rejects an incomplete mask and a wrong check digit', () => {
    expect(RowFormSchema.fieldError(cpf, '529.982.247')).toBeDefined()
    expect(RowFormSchema.fieldError(cpf, '123.456.789-00')).toBe(
      'CPF inválido: dígito verificador não confere',
    )
  })

  it('accepts a decimal with comma, dot and the Brazilian grouping', () => {
    expect(RowFormSchema.fieldError(price, '3,14')).toBe(undefined)
    expect(RowFormSchema.fieldError(price, '3.14')).toBe(undefined)
    expect(RowFormSchema.fieldError(price, '1.234,56')).toBe(undefined)
  })

  it('rejects a broken decimal grouping with the format message', () => {
    expect(RowFormSchema.fieldError(price, '1.23,4')).toBe(
      'Deve ser um número decimal (ex.: 1.234,56)',
    )
  })

  it('leaves an empty value to the required check', () => {
    expect(RowFormSchema.fieldError(title, '')).toBe(undefined)
  })
})

describe('RowFormSchema.payloadErrors', () => {
  it('a draft skips the required fields', () => {
    expect(
      RowFormSchema.payloadErrors({ title: null }, [title], 'draft'),
    ).toEqual({})
  })

  it('publishing reports the missing required field by slug', () => {
    const errors = RowFormSchema.payloadErrors(
      { title: null },
      [title],
      'publish',
    )
    expect(Object.keys(errors)).toEqual(['title'])
  })

  it('reports the text over the ceiling', () => {
    const errors = RowFormSchema.payloadErrors(
      { title: 'a'.repeat(1_001) },
      [title],
      'draft',
    )
    expect(Object.keys(errors)).toEqual(['title'])
  })
})

describe('RowFormSchema.resolver', () => {
  const email = textField('email', FIELD_FORMAT.EMAIL)
  const resolver = RowFormSchema.resolver([title, email, cpf])

  function resolve(
    values: RowValues,
    names: Array<string>,
  ): ReturnType<typeof resolver> {
    return resolver(values, undefined, {
      names,
      fields: {},
      shouldUseNativeValidation: false,
    })
  }

  it('reports the empty required field with the required message', async () => {
    const result = await resolve({ title: '', email: '' }, ['title', 'email'])
    expect(Object.keys(result.errors)).toEqual(['title'])
    expect(result.errors.title?.message).toBe('title é obrigatório')
  })

  it('reports a filled field in the wrong format with the format message', async () => {
    const result = await resolve({ title: 'x', email: 'not-an-email' }, [
      'title',
      'email',
    ])
    expect(Object.keys(result.errors)).toEqual(['email'])
    expect(result.errors.email?.message).toBe(
      RowFormSchema.validateField(email, 'not-an-email'),
    )
  })

  it('validates only the fields the form asks for', async () => {
    const result = await resolve({ title: '', cpf: '123.456.789-00' }, ['cpf'])
    expect(Object.keys(result.errors)).toEqual(['cpf'])
  })

  it('passes the raw form values on', async () => {
    const values = { title: 'x', cpf: '529.982.247-25' }
    const result = await resolve(values, ['title', 'cpf'])
    expect(result.errors).toEqual({})
    expect(result.values).toEqual(values)
  })
})
