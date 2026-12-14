import { describe, expect, it } from 'vitest'

import {
  MESSAGE_LOCALES,
  VALIDATION_TEXTS,
  VALUE_OBJECT_MESSAGES,
  cnpj,
  cpf,
  emailFormat,
  partialFields,
  phone,
  requiredWith,
  slug,
  validationFieldErrors,
  validationOptions,
  z,
} from './validator.js'
import type { MessageLocale } from './validator.js'

const schema = z.object({
  cpf: cpf().optional(),
  cnpj: cnpj().optional(),
  email: emailFormat().optional(),
  phone: phone().optional(),
  slug: slug().optional(),
})

class Probe {
  /** The messages of the first parse that failed; `[]` when it passed. */
  static messagesOf(data: Record<string, string>): string[] {
    const result = schema.safeParse(data, validationOptions('pt-BR'))
    if (result.success) return []
    return result.error.issues.map((issue) => issue.message)
  }
}

describe('value object rules', () => {
  it('pass the valid documents', () => {
    expect(
      Probe.messagesOf({
        cpf: '52998224725',
        cnpj: '11222333000181',
        email: 'ana@exemplo.com',
        phone: '11934567890',
        slug: 'clientes',
      }),
    ).toEqual([])
  })

  // Without the mask removal, the rule only accepts what gets written: the digits.
  it('report the stored format before the check digit', () => {
    expect(Probe.messagesOf({ cpf: '529.982.247-25' })).toEqual([
      VALUE_OBJECT_MESSAGES.cpfMask,
    ])
    expect(Probe.messagesOf({ cpf: '12345678900' })).toEqual([
      VALUE_OBJECT_MESSAGES.cpfCheckDigit,
    ])
    expect(Probe.messagesOf({ cnpj: '11.222.333/0001-81' })).toEqual([
      VALUE_OBJECT_MESSAGES.cnpjMask,
    ])
    expect(Probe.messagesOf({ cnpj: '11222333000180' })).toEqual([
      VALUE_OBJECT_MESSAGES.cnpjCheckDigit,
    ])
  })

  it('report e-mail, phone and slug out of shape', () => {
    expect(Probe.messagesOf({ email: 'ana@exemplo' })).toEqual([
      VALUE_OBJECT_MESSAGES.emailFormat,
    ])
    expect(Probe.messagesOf({ phone: '(11) 93456-7890' })).toEqual([
      VALUE_OBJECT_MESSAGES.phoneFormat,
    ])
    expect(Probe.messagesOf({ slug: 'Clientes' })).toEqual([
      VALUE_OBJECT_MESSAGES.slugFormat,
    ])
  })
})

/**
 * The rule messages in the three languages (`_standards/i18n.md` §3, §4): each
 * language's `error` labels the field and the array item in its language, and
 * the custom rules (CPF, slug...) too.
 */
describe('validationError', () => {
  const localized = z.object({
    name: z.string(),
    permissions: z.array(z.string().min(3)),
    cpf: cpf().optional(),
  })

  function messagesIn(
    locale: MessageLocale,
    data: Record<string, unknown>,
  ): string[] {
    const result = localized.safeParse(data, validationOptions(locale))
    if (result.success) return []
    return result.error.issues.map((issue) => issue.message)
  }

  const invalid = { permissions: ['ok', 'no'], cpf: '529.982.247-25' }

  it.each([
    [
      'pt-BR',
      [
        'Informe o nome',
        'Informe ao menos 3 caracteres (item 1)',
        'Informe ao menos 3 caracteres (item 2)',
        VALUE_OBJECT_MESSAGES.cpfMask,
      ],
    ],
    [
      'es',
      [
        'Informa el nombre',
        'Informa al menos 3 caracteres (elemento 1)',
        'Informa al menos 3 caracteres (elemento 2)',
        'Formato de CPF no válido. Usa los 11 dígitos, con o sin la máscara XXX.XXX.XXX-XX',
      ],
    ],
    [
      'en',
      [
        'Provide the name',
        'Provide at least 3 characters (item 1)',
        'Provide at least 3 characters (item 2)',
        'Invalid CPF format. Use the 11 digits, with or without the XXX.XXX.XXX-XX mask',
      ],
    ],
  ] as const)('%s answers in its language', (locale, expected) => {
    expect(messagesIn(locale, invalid)).toEqual(expected)
  })

  it('es and en have no empty text, dash or three dots', () => {
    for (const locale of ['es', 'en'] as const) {
      const { rules, labels } = VALIDATION_TEXTS[locale]
      for (const [key, text] of Object.entries({ ...rules, ...labels })) {
        expect(text.trim(), `${locale} ${key}`).not.toBe('')
        expect(text, `${locale} ${key}`).not.toMatch(/[—–]|\.\.\./)
      }
    }
  })

  it('lists the message languages', () => {
    expect(MESSAGE_LOCALES).toEqual(['pt-BR', 'es', 'en'])
  })

  it('keys the errors by the field path, without the request source', () => {
    const result = z
      .object({ params: z.object({ _id: z.string().min(1) }) })
      .safeParse({ params: { _id: '' } }, validationOptions('pt-BR'))

    expect(result.success).toBe(false)
    if (result.success) return
    expect(validationFieldErrors(result.error)).toEqual({
      _id: 'Informe o ID',
    })
  })
})

describe('partialFields', () => {
  const fields = () => ({
    name: z.string().trim().min(1),
    order: z.number(),
  })
  const update = z.object(partialFields(fields()))

  it('makes every field optional and keeps the omitted key out', () => {
    expect(update.parse({})).toEqual({})
    expect(update.parse({ order: 2 })).toEqual({ order: 2 })
  })

  it('refuses null and the empty string', () => {
    for (const body of [{ name: null }, { name: '' }, { order: null }]) {
      expect(update.safeParse(body).success).toBe(false)
    }
  })

  it('leaves the source fields untouched', () => {
    expect(z.object(fields()).safeParse({}).success).toBe(false)
  })
})

describe('requiredWith', () => {
  const form = requiredWith(
    z.object({
      host: z.string().nullable().optional(),
      port: z.number().nullable().optional(),
    }),
    'host',
    ['port'],
  )

  it('requires the dependents only when the trigger is filled', () => {
    expect(form.safeParse({ host: null }).success).toBe(true)
    const result = form.safeParse({ host: 'smtp' })

    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.error.issues.map((issue) => issue.path)).toEqual([['port']])
  })
})

describe('backend rules in the other languages', () => {
  it('finds the rule by name and interpolates its args', () => {
    const rule = z.string().superRefine((value, context) => {
      context.addIssue({
        code: 'custom',
        input: value,
        params: { rule: 'groupMatrixKeyInValues', key: value },
      })
    })

    const result = z
      .object({ x: rule })
      .safeParse({ x: 'k' }, validationOptions('en'))

    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.error.issues.map((issue) => issue.message)).toEqual([
      "The key 'k' is not in values",
    ])
  })
})
