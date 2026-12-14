import { describe, expect, it } from 'vitest'

import type { WorkspaceMemberCreateInput } from './workspace-member.entity'
import { WorkspaceMember } from './workspace-member.entity'

const AT = new Date('2026-10-16T12:00:00Z')

function input(
  overrides: Partial<WorkspaceMemberCreateInput> = {},
): WorkspaceMemberCreateInput {
  return {
    id: 'member-1',
    workspace: 'workspace-1',
    user: 'user-1',
    groups: ['group-1'],
    ...overrides,
  }
}

describe('WorkspaceMember.create', () => {
  it('is born live, without an inviter unless given', () => {
    expect(WorkspaceMember.create(input()).snapshot()).toMatchObject({
      groups: ['group-1'],
      invitedBy: null,
      trashed: false,
      trashedAt: null,
    })
    expect(
      WorkspaceMember.create(input({ invitedBy: 'admin-1' })).snapshot()
        .invitedBy,
    ).toBe('admin-1')
  })
})

describe('WorkspaceMember.changesGroups', () => {
  const member = WorkspaceMember.create(input({ groups: ['g1', 'g2'] }))

  it('is no change when nothing is requested', () => {
    expect(member.changesGroups([])).toBe(false)
  })

  it('is no change for the same set in another order', () => {
    expect(member.changesGroups(['g2', 'g1'])).toBe(false)
  })

  it('is a change when a group is added, dropped or swapped', () => {
    expect(member.changesGroups(['g1', 'g2', 'g3'])).toBe(true)
    expect(member.changesGroups(['g1'])).toBe(true)
    expect(member.changesGroups(['g1', 'g3'])).toBe(true)
  })
})

describe('WorkspaceMember.reinvite', () => {
  it('reuses a link in the trash with the new groups and inviter', () => {
    const member = WorkspaceMember.create(input())
    member.remove(AT)

    const result = member.reinvite({
      groups: ['group-2'],
      invitedBy: 'admin-1',
    })

    expect(result.isRight()).toBe(true)
    expect(member.snapshot()).toMatchObject({
      groups: ['group-2'],
      invitedBy: 'admin-1',
      trashed: false,
      trashedAt: null,
    })
  })

  it('refuses a live link, untouched', () => {
    const member = WorkspaceMember.create(input())

    const result = member.reinvite({ groups: ['group-2'], invitedBy: 'x' })

    expect(result.value).toEqual({ code: 'WORKSPACE_MEMBER_EXISTS' })
    expect(member.snapshot().groups).toEqual(['group-1'])
  })
})

describe('WorkspaceMember.regroup and remove', () => {
  it('swaps the groups for the given set', () => {
    const member = WorkspaceMember.create(input())

    member.regroup(['group-2', 'group-3'])

    expect(member.groups).toEqual(['group-2', 'group-3'])
  })

  it('sends the link to the trash at the given instant', () => {
    const member = WorkspaceMember.create(input())

    member.remove(AT)

    expect(member.snapshot()).toMatchObject({ trashed: true, trashedAt: AT })
  })

  it('never shares its groups by reference', () => {
    const groups = ['group-1']
    const member = WorkspaceMember.create(input({ groups }))

    groups.push('group-9')
    member.snapshot().groups.push('group-8')

    expect(member.groups).toEqual(['group-1'])
  })
})
