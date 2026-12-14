import { USER_STATUS } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import type { UserCreateInput, UserStatus } from '#domain/user/user.entity'
import { User } from '#domain/user/user.entity'
import { stores } from '#tests/stores-fixtures'

import { UserMemoryRepository } from './user.memory.repository'
import UserMongoRepository from './user.mongo.repository'
import type { UserRepository } from './user.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): UserRepository =>
    getInstanceByToken<UserRepository>(UserMongoRepository),
  memory: (): UserRepository => new UserMemoryRepository(),
} satisfies Record<string, () => UserRepository>

const AT = new Date('2026-10-16T12:00:00Z')
const GROUP = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const OTHER_GROUP = 'bbbbbbbbbbbbbbbbbbbbbbbb'

describe.each(Object.entries(IMPLEMENTATIONS))(
  'UserRepository (%s)',
  (_name, make) => {
    let users: UserRepository

    beforeEach(async () => {
      await stores.users.collection().deleteMany({})
      users = make()
    })

    async function seed(
      overrides: Partial<UserCreateInput> & { status?: UserStatus } = {},
    ): Promise<User> {
      const { status, ...input } = overrides
      const id = users.nextId()
      const created = User.create({
        id,
        name: 'Ana',
        email: `${id}@lowcodejs.test`,
        password: 'hash:secret',
        group: GROUP,
        ...input,
      })
      if (created.isLeft()) throw new Error(created.value.code)
      if (status) created.value.update({ status })
      await users.create(created.value)
      return created.value
    }

    it('create then findActiveById returns the state, hash included', async () => {
      const user = await seed({ name: 'Ana', groups: [OTHER_GROUP] })

      expect((await users.findActiveById(user.id))?.snapshot()).toMatchObject({
        id: user.id,
        name: 'Ana',
        password: 'hash:secret',
        status: USER_STATUS.ACTIVE,
        group: GROUP,
        groups: [OTHER_GROUP],
        notificationsEnabled: true,
        sessionVersion: 0,
        trashed: false,
      })
    })

    it('the views never carry the hash', async () => {
      const user = await seed()

      const view = await users.findActiveView(user.id)

      expect(view?._id).toBe(user.id)
      expect(view?.password ?? '').toBe('')
    })

    it('finds by e-mail only the live account', async () => {
      const user = await seed({ email: 'ana@example.com' })

      expect((await users.findActiveByEmail('ana@example.com'))?.id).toBe(
        user.id,
      )
      expect(await users.findActiveIdByEmail('ana@example.com')).toBe(user.id)

      await users.trash([user.id], AT)

      expect(await users.findActiveByEmail('ana@example.com')).toBeNull()
      expect(await users.findActiveIdByEmail('ana@example.com')).toBeNull()
      expect((await users.findTrashedById(user.id))?.id).toBe(user.id)
    })

    it('emailTaken sees the trash and skips the account itself', async () => {
      const live = await seed({ email: 'live@example.com' })
      const trashed = await seed({ email: 'trashed@example.com' })
      await users.trash([trashed.id], AT)

      expect(await users.emailTaken('live@example.com')).toBe('active')
      expect(await users.emailTaken('trashed@example.com')).toBe('trashed')
      expect(await users.emailTaken('live@example.com', live.id)).toBeNull()
      expect(await users.emailTaken('none@example.com')).toBeNull()
      expect(await users.activeEmailTaken('live@example.com')).toBe(true)
      expect(await users.activeEmailTaken('trashed@example.com')).toBe(false)
    })

    it('existsActiveByIdOrEmail takes the id or the e-mail', async () => {
      const user = await seed({ email: 'ana@example.com' })

      expect(await users.existsActiveByIdOrEmail(user.id)).toBe(true)
      expect(await users.existsActiveByIdOrEmail('ana@example.com')).toBe(true)
      expect(await users.existsActiveByIdOrEmail('x@example.com')).toBe(false)
    })

    it('group questions: main or additional, live only', async () => {
      const main = await seed({ group: GROUP })
      await seed({ group: OTHER_GROUP, groups: [GROUP] })

      expect(await users.existsInGroup(GROUP)).toBe(true)
      expect(await users.existsWithMainGroup(GROUP)).toBe(true)
      expect(await users.firstIdWithMainGroup(GROUP)).toBe(main.id)
      expect(await users.findActiveIdInGroup(OTHER_GROUP)).not.toBeNull()

      await users.trash([main.id], AT)

      expect(await users.existsWithMainGroup(GROUP)).toBe(false)
      expect(await users.existsInGroup(GROUP)).toBe(true)
    })

    it('save writes the state; a gone account answers null', async () => {
      const user = await seed()

      user.update({ name: 'Ana Maria', status: USER_STATUS.INACTIVE })
      expect((await users.save(user))?.id).toBe(user.id)

      expect((await users.findActiveById(user.id))?.snapshot()).toMatchObject({
        name: 'Ana Maria',
        status: USER_STATUS.INACTIVE,
        sessionVersion: 1,
      })

      expect(await users.deleteById(user.id)).toBe(true)
      expect(await users.save(user)).toBeNull()
      expect(await users.deleteById(user.id)).toBe(false)
    })

    it('trash ends the sessions; restore brings back; delete only from the trash', async () => {
      const a = await seed()
      const b = await seed()

      expect(await users.trash([a.id, b.id], AT)).toBe(2)
      expect(await users.trash([a.id], AT)).toBe(0)
      expect((await users.findTrashedById(a.id))?.snapshot()).toMatchObject({
        trashed: true,
        trashedAt: AT,
        sessionVersion: 1,
      })
      expect([...(await users.trashedIds())].sort()).toEqual(
        [a.id, b.id].sort(),
      )

      expect(await users.restore([a.id])).toBe(1)
      expect(await users.delete([a.id, b.id])).toBe(1)
      expect(await users.findActiveById(a.id)).not.toBeNull()
      expect(await users.existingIdsAmong([a.id, b.id])).toEqual(
        new Set([a.id]),
      )
    })

    it('changeStatus moves the live accounts, ending sessions on request', async () => {
      const a = await seed()
      const b = await seed()
      await users.trash([b.id], AT)

      expect(
        await users.changeStatus([a.id, b.id], USER_STATUS.INACTIVE, true),
      ).toBe(1)
      expect((await users.findActiveById(a.id))?.snapshot()).toMatchObject({
        status: USER_STATUS.INACTIVE,
        sessionVersion: 1,
      })

      await users.endSessions(a.id)
      expect(
        (await users.findActiveById(a.id))?.snapshot().sessionVersion,
      ).toBe(2)
    })

    it('the views by ids: live, enabled and trashed', async () => {
      const live = await seed()
      const disabled = await seed({ status: USER_STATUS.INACTIVE })
      const trashed = await seed()
      await users.trash([trashed.id], AT)
      const ids = [live.id, disabled.id, trashed.id]

      const idsOf = (list: ReadonlyArray<{ _id: string }>): string[] =>
        list.map((item) => item._id).sort()

      expect(idsOf(await users.listActiveViews(ids))).toEqual(
        [live.id, disabled.id].sort(),
      )
      expect(idsOf(await users.listEnabledViews(ids))).toEqual([live.id])
      expect(idsOf(await users.listTrashedViews(ids))).toEqual([trashed.id])
      expect(idsOf(await users.listTrashedViews(null))).toEqual([trashed.id])
      expect((await users.detail(trashed.id))?._id).toBe(trashed.id)
      expect(await users.findActiveView(trashed.id)).toBeNull()
    })

    it('findActiveByReferences matches id, e-mail or name, inside `within`', async () => {
      const ana = await seed({ name: 'Ana', email: 'ana@example.com' })
      const bia = await seed({ name: 'Bia', email: 'bia@example.com' })

      const byName = await users.findActiveByReferences(['ana'], null)
      expect(byName.map((user) => user._id)).toEqual([ana.id])

      const byEmail = await users.findActiveByReferences(
        ['BIA@example.com'],
        null,
      )
      expect(byEmail.map((user) => user._id)).toEqual([bia.id])

      expect(
        await users.findActiveByReferences(['Ana', bia.id], [bia.id]),
      ).toHaveLength(1)
      expect(await users.findActiveByReferences(['Ana'], [])).toEqual([])
    })

    it('the listing filters, sorts by name and pages', async () => {
      const carla = await seed({ name: 'Carla', email: 'carla@example.com' })
      const ana = await seed({ name: 'Ana', email: 'ana@example.com' })
      const bia = await seed({
        name: 'Bia',
        email: 'bia@example.com',
        status: USER_STATUS.INACTIVE,
      })

      const all = { trashed: false, memberIds: null }
      expect(await users.countMatching(all)).toBe(3)
      expect(
        (await users.pageMatching({ ...all, sort: {}, skip: 0, limit: 2 })).map(
          (user) => user._id,
        ),
      ).toEqual([ana.id, bia.id])
      expect(
        (
          await users.pageMatching({
            ...all,
            sort: { name: 'desc' },
            skip: 0,
            limit: 1,
          })
        ).map((user) => user._id),
      ).toEqual([carla.id])
      expect(
        await users.countMatching({ ...all, status: USER_STATUS.INACTIVE }),
      ).toBe(1)
      expect(await users.countMatching({ ...all, search: 'CARLA' })).toBe(1)
      expect(
        await users.countMatching({ ...all, memberIds: [ana.id, bia.id] }),
      ).toBe(2)
      expect(
        await users.countMatching({ trashed: true, memberIds: null }),
      ).toBe(0)

      const recent = await users.recentMatching(all, 2)
      expect(recent).toHaveLength(2)
      expect(recent.every((user) => user.createdAt instanceof Date)).toBe(true)
    })

    it('the picker sees only enabled live members, by name', async () => {
      const bia = await seed({ name: 'Bia' })
      const ana = await seed({ name: 'Ana' })
      const off = await seed({ name: 'Off', status: USER_STATUS.INACTIVE })
      await seed({ name: 'Outside' })
      const memberIds = [bia.id, ana.id, off.id]

      const page = await users.pageLookup({ memberIds, skip: 0, limit: 10 })
      expect(page.map((user) => user._id)).toEqual([ana.id, bia.id])
      expect(await users.countLookup({ memberIds, search: 'bi' })).toBe(1)
    })

    it('provision upserts by e-mail, back from the trash', async () => {
      const user = await seed({ email: 'demo@example.com' })
      await users.trash([user.id], AT)

      await users.provision([
        {
          name: 'Demo',
          email: 'demo@example.com',
          password: 'hash:demo',
          status: USER_STATUS.ACTIVE,
          group: OTHER_GROUP,
        },
        {
          name: 'Novo',
          email: 'novo@example.com',
          password: 'hash:novo',
          status: USER_STATUS.ACTIVE,
          group: GROUP,
        },
      ])

      expect((await users.findActiveById(user.id))?.snapshot()).toMatchObject({
        name: 'Demo',
        password: 'hash:demo',
        group: OTHER_GROUP,
      })
      expect(await users.findActiveIdByEmail('novo@example.com')).not.toBeNull()
    })
  },
)
