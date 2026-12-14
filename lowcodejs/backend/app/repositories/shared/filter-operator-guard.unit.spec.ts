import { describe, expect, it } from 'vitest'

import { USER_MODEL } from '#models/user'
import { ModelCast } from '#repositories/shared/model-cast'
import { ScopedCollection } from '#repositories/shared/scoped-collection'

/**
 * Two exits of the data layer that ignored its guards:
 * - `ModelCast.castFilter` let any top-level operator go on raw. `$where` and
 *   `$function` execute JavaScript on the database server.
 * - `distinct` did not go through the projection that hides the `hidden` fields:
 *   `distinct('password')` returned the hashes.
 */
describe('data layer: operators and hidden fields', () => {
  it.each(['$where', '$function', '$expr'])(
    'castFilter refuses %s at the top level',
    (operator) => {
      expect(() =>
        ModelCast.castFilter(USER_MODEL.fields, { [operator]: 'x' }),
      ).toThrow(/nao permitido/)
    },
  )

  it('castFilter keeps accepting the logical ones', () => {
    expect(
      ModelCast.castFilter(USER_MODEL.fields, {
        $or: [{ name: 'a' }, { name: 'b' }],
      }),
    ).toEqual({ $or: [{ name: 'a' }, { name: 'b' }] })
  })

  it('distinct refuses a hidden field before touching the database', async () => {
    const users = new ScopedCollection(() => {
      throw new Error('nao deveria abrir o banco')
    }, USER_MODEL)

    await expect(async () => users.distinct('password')).rejects.toThrow(
      /Campo oculto/,
    )
  })
})
