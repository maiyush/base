import { describe, expect, it } from 'vitest'

import { actorOf } from '#tests/actor-fixtures'

import { rowSignals } from './_shared.row-signals'

describe('rowSignals', () => {
  it('turns the actor into the id the row services read', () => {
    expect(
      rowSignals({
        slug: 'clientes',
        actor: actorOf('user-1'),
        locale: 'es',
        __isOwner: true,
      }),
    ).toEqual({ slug: 'clientes', actorUserId: 'user-1', __isOwner: true })
  })

  it('keeps the visitor without an id, and the locale out of the filters', () => {
    expect(
      rowSignals({ slug: 'clientes', actor: null, locale: 'pt-BR' }),
    ).toEqual({
      slug: 'clientes',
      actorUserId: undefined,
    })
  })
})
