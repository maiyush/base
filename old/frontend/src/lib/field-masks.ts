import type { Mask } from 'use-mask-input'

import { FIELD_FORMAT } from './entity'

// Static mask of `use-mask-input`: `9` is a digit, the rest is literal
// (_doc-lib/use-mask-input.md#tutorial-basics/static-mask). The phone list
// switches from landline to mobile as you type.
export const PHONE_MASK: Mask = ['(99) 9999-9999', '(99) 99999-9999']

export const CPF_MASK: Mask = '999.999.999-99'

export const CNPJ_MASK: Mask = '99.999.999/9999-99'

const MASK_BY_FORMAT: Readonly<Record<string, Mask | undefined>> = {
  [FIELD_FORMAT.PHONE]: PHONE_MASK,
  [FIELD_FORMAT.CPF]: CPF_MASK,
  [FIELD_FORMAT.CNPJ]: CNPJ_MASK,
}

export function getMaskConfig(format: string | null | undefined): Mask | null {
  if (!format) return null
  return MASK_BY_FORMAT[format] ?? null
}

export function isFormatMasked(format: string | null | undefined): boolean {
  return getMaskConfig(format) !== null
}

export function isPasswordFormat(format: string | null | undefined): boolean {
  return format === FIELD_FORMAT.PASSWORD
}

export function getInputTypeForFormat(
  format: string | null | undefined,
): string {
  switch (format) {
    case FIELD_FORMAT.EMAIL:
      return 'email'
    case FIELD_FORMAT.URL:
      return 'url'
    default:
      return 'text'
  }
}

type InputMode = 'numeric' | 'decimal' | 'email' | 'url' | 'tel'

const INPUT_MODE_BY_FORMAT: Readonly<Record<string, InputMode | undefined>> = {
  [FIELD_FORMAT.INTEGER]: 'numeric',
  [FIELD_FORMAT.DECIMAL]: 'decimal',
  [FIELD_FORMAT.EMAIL]: 'email',
  [FIELD_FORMAT.URL]: 'url',
  [FIELD_FORMAT.PHONE]: 'tel',
}

export function getInputModeForFormat(
  format: string | null | undefined,
): InputMode | undefined {
  if (!format) return undefined
  return INPUT_MODE_BY_FORMAT[format]
}
