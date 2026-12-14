import { describe, expect, it } from 'vitest'

import type HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'
import type { MenuUrlRefusal } from '#services/menu/menu.service'

import {
  menuDeleteException,
  menuIconException,
  menuInitialException,
  menuParentException,
  menuParentNotFoundException,
  menuRestoreException,
  menuSlugTakenException,
  menuTypeException,
  menuUrlException,
} from './_shared.menu-refusal'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

/** The status and code a client reads: the contract that cannot drift. */
function answer(exception: HTTPException): [number, string] {
  return [exception.status, exception.code]
}

describe('menu refusals', () => {
  it('a separator as initial page answers 400 INVALID_PARAMETERS', () => {
    expect(
      answer(
        menuInitialException(t, { code: 'MENU_SEPARATOR_CANNOT_BE_INITIAL' }),
      ),
    ).toEqual([400, 'INVALID_PARAMETERS'])
  })

  it('a separator with active children changing type answers 409', () => {
    expect(
      answer(menuTypeException(t, { code: 'MENU_SEPARATOR_HAS_CHILDREN' })),
    ).toEqual([409, 'SEPARATOR_HAS_CHILDREN'])
  })

  it.each([['MENU_SELF_PARENT'], ['MENU_CIRCULAR_PARENT']] as const)(
    '%s answers 400 CIRCULAR_REFERENCE',
    (code) => {
      expect(answer(menuParentException(t, { code }))).toEqual([
        400,
        'CIRCULAR_REFERENCE',
      ])
    },
  )

  it('a missing parent answers 404 PARENT_MENU_NOT_FOUND', () => {
    expect(answer(menuParentNotFoundException(t))).toEqual([
      404,
      'PARENT_MENU_NOT_FOUND',
    ])
  })

  it('a taken slug answers 409 MENU_ALREADY_EXISTS on create and restore', () => {
    expect(answer(menuSlugTakenException(t))).toEqual([
      409,
      'MENU_ALREADY_EXISTS',
    ])
    expect(
      answer(menuRestoreException(t, { code: 'MENU_SLUG_TAKEN' })),
    ).toEqual([409, 'MENU_ALREADY_EXISTS'])
  })

  it('a trashed parent answers 409 PARENT_MENU_TRASHED', () => {
    expect(
      answer(menuRestoreException(t, { code: 'MENU_PARENT_TRASHED' })),
    ).toEqual([409, 'PARENT_MENU_TRASHED'])
  })

  it('deleting an item with active children answers 409 MENU_HAS_CHILDREN', () => {
    expect(
      answer(menuDeleteException(t, { code: 'MENU_HAS_ACTIVE_CHILDREN' })),
    ).toEqual([409, 'MENU_HAS_CHILDREN'])
  })

  it.each([
    ['TABLE_REQUIRED', 400, 'INVALID_PARAMETERS'],
    ['TABLE_NOT_FOUND', 404, 'TABLE_NOT_FOUND'],
    ['MODULE_REQUIRED', 400, 'INVALID_PARAMETERS'],
    ['MODULE_NOT_FOUND', 404, 'EXTENSION_NOT_FOUND'],
    ['MODULE_INACTIVE', 400, 'EXTENSION_NOT_ACTIVE'],
  ] satisfies Array<[MenuUrlRefusal, number, string]>)(
    'the url refusal %s answers %i %s',
    (refusal, status, code) => {
      expect(answer(menuUrlException(t, refusal))).toEqual([status, code])
    },
  )
})

// Per-field `errors` come out in the requester's language, like the message (`i18n.md` §3).
describe('errors by field', () => {
  it('follows the request language', () => {
    const i18n = new I18nService()

    expect(menuIconException(i18n.translator('en')).errors).toEqual({
      icon: 'Use an image uploaded to this installation storage',
    })
    expect(menuSlugTakenException(i18n.translator('es')).errors).toEqual({
      name: 'El menú ya existe',
    })
  })
})
