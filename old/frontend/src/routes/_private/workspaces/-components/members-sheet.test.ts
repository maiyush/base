import { describe, expect, it } from 'vitest'

import { makeUser, makeWorkspaceMember } from '#/lib/test-factories'
import type { AdministratorWorkspaceMemberShowResponse } from '@lowcodejs/shared'

import { filterMembers } from './members-sheet'

/** A link to a deleted user arrived with `user: null` and brought down the screen. */
describe('filterMembers', () => {
  it('discards a member without a user', () => {
    const members: Array<AdministratorWorkspaceMemberShowResponse> = [
      makeWorkspaceMember({ _id: 'a', user: null }),
      makeWorkspaceMember({
        _id: 'b',
        user: makeUser({ _id: 'u1', name: 'Ana', email: 'a@x.com' }),
      }),
    ]

    const visible = filterMembers(members, '', 'asc')
    expect(visible.map((member) => member._id)).toEqual(['b'])
  })
})
