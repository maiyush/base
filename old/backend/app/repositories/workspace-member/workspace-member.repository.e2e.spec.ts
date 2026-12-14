import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import type { WorkspaceMember } from '#domain/workspace-member/workspace-member.entity'
import { stores } from '#tests/stores-fixtures'

import { WorkspaceMemberMemoryRepository } from './workspace-member.memory.repository'
import WorkspaceMemberMongoRepository from './workspace-member.mongo.repository'
import type {
  WorkspaceEnrollment,
  WorkspaceMemberRepository,
} from './workspace-member.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): WorkspaceMemberRepository =>
    getInstanceByToken<WorkspaceMemberRepository>(
      WorkspaceMemberMongoRepository,
    ),
  memory: (): WorkspaceMemberRepository =>
    new WorkspaceMemberMemoryRepository(),
} satisfies Record<string, () => WorkspaceMemberRepository>

const ARCHIVED_AT = new Date('2026-10-16T12:00:00Z')
const BEFORE = new Date('2026-10-01T12:00:00Z')

function id(): string {
  return new ObjectId().toHexString()
}

describe.each(Object.entries(IMPLEMENTATIONS))(
  'WorkspaceMemberRepository (%s)',
  (_name, make) => {
    let members: WorkspaceMemberRepository
    let workspace: string
    let other: string

    beforeEach(async () => {
      await stores.workspaceMembers.collection().deleteMany({})
      members = make()
      workspace = id()
      other = id()
    })

    async function enroll(
      overrides: Partial<WorkspaceEnrollment> = {},
    ): Promise<WorkspaceMember> {
      return members.enroll({
        workspace,
        user: id(),
        groups: [],
        ...overrides,
      })
    }

    it('enroll stores the link, without an inviter unless given', async () => {
      const group = id()
      const member = await enroll({ groups: [group] })

      expect(
        (await members.findActiveOf(workspace, member.user))?.snapshot(),
      ).toMatchObject({
        id: member.id,
        workspace,
        groups: [group],
        invitedBy: null,
        trashed: false,
      })
    })

    it('enroll refuses a second link of the account in the workspace', async () => {
      const member = await enroll()

      await expect(enroll({ user: member.user })).rejects.toThrow()
    })

    it('save writes the removal; findOf still reads it, findActiveOf does not', async () => {
      const member = await enroll()
      member.remove(ARCHIVED_AT)

      expect((await members.save(member))?.snapshot()).toMatchObject({
        trashed: true,
        trashedAt: ARCHIVED_AT,
      })
      expect(await members.findActiveOf(workspace, member.user)).toBeNull()
      expect((await members.findOf(workspace, member.user))?.id).toBe(member.id)
    })

    it('save writes the reinvite with the groups and the inviter', async () => {
      const member = await enroll()
      member.remove(ARCHIVED_AT)
      await members.save(member)
      const group = id()
      const inviter = id()

      member.reinvite({ groups: [group], invitedBy: inviter })
      await members.save(member)

      expect(
        (await members.findActiveOf(workspace, member.user))?.snapshot(),
      ).toMatchObject({ groups: [group], invitedBy: inviter, trashed: false })
    })

    it('the plane reads answer by workspace, group and account', async () => {
      const group = id()
      const first = await enroll({ groups: [group] })
      const second = await enroll()
      await enroll({ workspace: other, user: second.user })
      const gone = await enroll({ groups: [group] })
      gone.remove(ARCHIVED_AT)
      await members.save(gone)

      expect((await members.activeUserIdsOf(workspace)).sort()).toEqual(
        [first.user, second.user].sort(),
      )
      expect(await members.activeUserIdsInGroups(workspace, [group])).toEqual([
        first.user,
      ])
      expect((await members.activeWorkspaceIdsOf(second.user)).sort()).toEqual(
        [workspace, other].sort(),
      )
      expect(await members.isActiveMember(first.user, workspace)).toBe(true)
      expect(await members.isActiveMember(gone.user, workspace)).toBe(false)
      expect(
        await members.isActiveMemberElsewhere(second.user, workspace),
      ).toBe(true)
      expect(await members.isActiveMemberElsewhere(first.user, workspace)).toBe(
        false,
      )
      expect(await members.groupHasActiveMembers(group)).toBe(true)
      expect(await members.groupHasActiveMembers(id())).toBe(false)
      expect(
        (await members.listActiveOf(workspace)).map((item) => item.id).sort(),
      ).toEqual([first.id, second.id].sort())
    })

    it('the archive cascade goes and comes back with only what it carried', async () => {
      const carried = await enroll()
      const removed = await enroll()
      removed.remove(BEFORE)
      await members.save(removed)
      const elsewhere = await enroll({ workspace: other })

      await members.archiveAllOf(workspace, ARCHIVED_AT)
      expect(await members.activeUserIdsOf(workspace)).toEqual([])
      expect(await members.isActiveMember(elsewhere.user, other)).toBe(true)

      await members.restoreArchivedOf(workspace, ARCHIVED_AT)
      expect(await members.activeUserIdsOf(workspace)).toEqual([carried.user])
    })

    it('deletes every link of a workspace, or of the accounts', async () => {
      const first = await enroll()
      const second = await enroll({ workspace: other })
      const third = await enroll({ workspace: other })

      await members.deleteAllOf(workspace)
      expect(await members.findOf(workspace, first.user)).toBeNull()

      await members.deleteOfUsers([second.user])
      expect(await members.findOf(other, second.user)).toBeNull()
      expect((await members.findOf(other, third.user))?.id).toBe(third.id)
    })

    it('detail answers the link with no group to load', async () => {
      const member = await enroll()

      expect(await members.detail(member.id)).toMatchObject({
        _id: member.id,
        workspace,
        user: member.user,
        groups: [],
      })
      expect(
        await members.activeDetailOf(workspace, member.user),
      ).toMatchObject({ _id: member.id })
    })
  },
)
