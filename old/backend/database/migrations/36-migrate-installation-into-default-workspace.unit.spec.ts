import { describe, expect, it } from 'vitest'

import { WorkspaceMember } from './_shared.workspace-member'

/** The account groups that 36 (and 40, 45) carry into the workspace link. */
describe('migration 36: account groups in the link', () => {
  it('merges group and groups without repeating, in order', () => {
    expect(
      WorkspaceMember.userGroupIds({ group: 'a', groups: ['b', 'a', 'c'] }),
    ).toEqual(['a', 'b', 'c'])
    expect(WorkspaceMember.userGroupIds({})).toEqual([])
  })

  it('dropFalsy removes the empty one from the list (40)', () => {
    expect(
      WorkspaceMember.userGroupIds(
        { group: null, groups: ['', 'b'] },
        { dropFalsy: true },
      ),
    ).toEqual(['b'])
    expect(
      WorkspaceMember.userGroupIds({ group: null, groups: ['', 'b'] }),
    ).toEqual(['', 'b'])
  })

  it('sameIds compares by text and by order', () => {
    expect(WorkspaceMember.sameIds(['a', 'b'], ['a', 'b'])).toBe(true)
    expect(WorkspaceMember.sameIds(['a', 'b'], ['b', 'a'])).toBe(false)
    expect(WorkspaceMember.sameIds(['a'], ['a', 'b'])).toBe(false)
  })
})
