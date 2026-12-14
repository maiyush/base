import { describe, expect, it } from 'vitest'

import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import { m } from '#/paraglide/messages.js'
import { baseLocale, overwriteGetLocale } from '#/paraglide/runtime.js'
import { SettingUpdateFormValidator } from '#/routes/_private/settings/-components/settings-constants'
import { z } from '@lowcodejs/shared'

import {
  fieldFormMessages,
  messages,
  screenMessages,
  workspaceFormMessages,
} from './validator-messages'
import type { ScreenMessages } from './validator-messages'

/** The messages a payload fails with, under the given screen messages. */
function messagesFor(
  schema: z.ZodType,
  payload: unknown,
  screen: ScreenMessages,
): Array<string> {
  const result = schema.safeParse(payload, { error: screen.error })
  if (result.success) return []
  return result.error.issues.map((issue) => issue.message)
}

describe('validation messages', () => {
  it('fills the rule message with the field label, in Portuguese', () => {
    expect(messagesFor(z.object({ name: z.string() }), {}, messages)).toEqual([
      'Informe o nome',
    ])
  })

  it('names an array item by its array and its 1-based position', () => {
    expect(
      messagesFor(
        z.object({ permissions: z.array(z.string()) }),
        { permissions: ['ok', 1] },
        messages,
      ),
    ).toEqual(['Informe as permissões (item 2)'])
  })

  it('lets a screen rename a label without touching the global one', () => {
    const schema = z.object({ name: z.string() })

    expect(messagesFor(schema, {}, fieldFormMessages)).toEqual([
      'Informe o título exibido',
    ])
    expect(messagesFor(schema, {}, messages)).toEqual(['Informe o nome'])
  })

  it('lets a screen override one field rule', () => {
    expect(
      messagesFor(
        z.object({ name: z.string().trim().min(1) }),
        { name: '   ' },
        workspaceFormMessages,
      ),
    ).toEqual(['Informe o nome'])
  })

  it('reads the screen text in the current locale, at message time', () => {
    const schema = z.object({ name: z.string().max(3) })
    const provider = screenMessages({
      'name.maxLength': () =>
        m.clone_table_validation_prefix_max({ max: '{{ max }}' }),
    })

    expect(messagesFor(schema, { name: 'abcd' }, provider)).toEqual([
      'O prefixo deve ter no máximo 3 caracteres',
    ])

    overwriteGetLocale(() => 'en')
    try {
      expect(messagesFor(schema, { name: 'abcd' }, provider)).toEqual([
        'The prefix must have at most 3 characters',
      ])
    } finally {
      overwriteGetLocale(() => baseLocale)
    }
  })

  // The shared texts of the current locale, with the screen labels on top.
  it.each([
    {
      locale: 'pt-BR',
      name: 'Informe o nome',
      item: 'Informe as permissões (item 2)',
      screen: 'Informe o título exibido',
    },
    {
      locale: 'es',
      name: 'Informa el nombre',
      item: 'Informa los permisos (elemento 2)',
      screen: 'Informa el título mostrado',
    },
    {
      locale: 'en',
      name: 'Provide the name',
      item: 'Provide the permissions (item 2)',
      screen: 'Provide the displayed title',
    },
  ] as const)(
    'reads the shared rule and label texts in $locale',
    ({ locale, name, item, screen }) => {
      overwriteGetLocale(() => locale)
      try {
        expect(
          messagesFor(z.object({ name: z.string() }), {}, messages),
        ).toEqual([name])
        expect(
          messagesFor(
            z.object({ permissions: z.array(z.string()) }),
            { permissions: ['ok', 1] },
            messages,
          ),
        ).toEqual([item])
        expect(
          messagesFor(z.object({ name: z.string() }), {}, fieldFormMessages),
        ).toEqual([screen])
      } finally {
        overwriteGetLocale(() => baseLocale)
      }
    },
  )

  // The rules only the screen has, in the three locales.
  it.each([
    {
      locale: 'pt-BR',
      positive: 'Informe um número positivo',
      http: 'Informe uma URL válida (http ou https)',
      iife: 'O código deve estar no formato IIFE: (async () => { ... })();',
    },
    {
      locale: 'es',
      positive: 'Informa un número positivo',
      http: 'Informa una URL válida (http o https)',
      iife: 'El código debe estar en formato IIFE: (async () => { ... })();',
    },
    {
      locale: 'en',
      positive: 'Provide a positive number',
      http: 'Provide a valid URL (http or https)',
      iife: 'The code must be in IIFE format: (async () => { ... })();',
    },
  ] as const)(
    'reads the screen-only rules in $locale',
    ({ locale, positive, http, iife }) => {
      overwriteGetLocale(() => locale)
      try {
        const schema = SettingUpdateFormValidator.pick({
          FILE_UPLOAD_MAX_SIZE: true,
          LLM_BASE_URL: true,
        }).extend({ code: FormSchema.asyncIife() })
        expect(
          messagesFor(
            schema,
            { FILE_UPLOAD_MAX_SIZE: '-1', LLM_BASE_URL: 'ftp://x', code: 'x' },
            messages,
          ),
        ).toEqual([positive, http, iife])
      } finally {
        overwriteGetLocale(() => baseLocale)
      }
    },
  )
})
