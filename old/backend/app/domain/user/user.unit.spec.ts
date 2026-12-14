import { USER_STATUS } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import type { UserCreateInput } from './user.entity'
import { User } from './user.entity'

const AT = new Date('2026-10-16T12:00:00Z')

function input(overrides: Partial<UserCreateInput> = {}): UserCreateInput {
  return {
    id: 'user-1',
    name: 'Ana',
    email: 'ana@example.com',
    password: 'hash:old',
    group: 'group-1',
    ...overrides,
  }
}

function born(overrides: Partial<UserCreateInput> = {}): User {
  const created = User.create(input(overrides))
  if (created.isLeft()) throw new Error(created.value.code)
  return created.value
}

describe('User.create', () => {
  it('is born active, enabled for notifications, on generation zero', () => {
    expect(born({ groups: ['group-2'] }).snapshot()).toMatchObject({
      status: USER_STATUS.ACTIVE,
      group: 'group-1',
      groups: ['group-2'],
      notificationsEnabled: true,
      sessionVersion: 0,
      locale: 'pt-BR',
      trashed: false,
      trashedAt: null,
    })
  })

  it('refuses an account without the main group', () => {
    expect(User.create(input({ group: '' })).value).toEqual({
      code: 'USER_GROUP_NOT_INFORMED',
    })
    expect(User.create(input({ group: null })).value).toEqual({
      code: 'USER_GROUP_NOT_INFORMED',
    })
  })
})

describe('User.requireGroup', () => {
  it('answers the group, or the missing fact', () => {
    expect(User.requireGroup('group-1').value).toBe('group-1')
    expect(User.requireGroup(undefined).value).toEqual({
      code: 'USER_GROUP_NOT_INFORMED',
    })
  })
})

describe('User sessions', () => {
  it('opens a session only for an enabled account', () => {
    const user = born()
    expect(user.openSession().isRight()).toBe(true)

    user.update({ status: USER_STATUS.INACTIVE })

    expect(user.openSession().value).toEqual({ code: 'USER_INACTIVE' })
    expect(User.ensureEnabled(USER_STATUS.INACTIVE).value).toEqual({
      code: 'USER_INACTIVE',
    })
    expect(User.ensureEnabled(USER_STATUS.ACTIVE).isRight()).toBe(true)
  })

  it('a new password replaces the hash and ends the sessions', () => {
    const user = born()

    user.changePassword('hash:new')

    expect(user.snapshot()).toMatchObject({
      password: 'hash:new',
      sessionVersion: 1,
    })
  })

  it('only disabling ends the sessions of a status batch', () => {
    expect(User.statusEndsSessions(USER_STATUS.INACTIVE)).toBe(true)
    expect(User.statusEndsSessions(USER_STATUS.ACTIVE)).toBe(false)
  })
})

describe('User e-mail change', () => {
  it('a requested e-mail waits, and nothing else changes', () => {
    const user = born()

    user.requestEmailChange('nova@example.com')

    expect(user.email).toBe('ana@example.com')
    expect(user.pendingEmail).toBe('nova@example.com')
    expect(user.snapshot().sessionVersion).toBe(0)
  })

  it('confirming takes the e-mail, clears the wait and ends the sessions', () => {
    const user = born()
    user.requestEmailChange('nova@example.com')

    const confirmed = user.confirmEmailChange()

    expect(confirmed.isRight()).toBe(true)
    expect(user.email).toBe('nova@example.com')
    expect(user.pendingEmail).toBeNull()
    expect(user.snapshot().sessionVersion).toBe(1)
  })

  it('has nothing to confirm without a request', () => {
    const confirmed = born().confirmEmailChange()

    expect(confirmed.isLeft() && confirmed.value.code).toBe(
      'USER_EMAIL_CHANGE_NOT_PENDING',
    )
  })

  it('an e-mail edit by the administration drops the stale request', () => {
    const user = born()
    user.requestEmailChange('nova@example.com')

    user.update({ email: 'admin@example.com' })

    expect(user.pendingEmail).toBeNull()
  })
})

describe('User self guards', () => {
  it('refuses disabling the own account, and only that', () => {
    expect(
      User.refuseSelfDeactivation({
        target: 'a',
        actor: 'a',
        status: USER_STATUS.INACTIVE,
      }).value,
    ).toEqual({ code: 'USER_CANNOT_DEACTIVATE_SELF' })
    expect(
      User.refuseSelfDeactivation({
        target: 'a',
        actor: 'a',
        status: USER_STATUS.ACTIVE,
      }).isRight(),
    ).toBe(true)
    expect(
      User.refuseSelfDeactivation({
        target: 'b',
        actor: 'a',
        status: USER_STATUS.INACTIVE,
      }).isRight(),
    ).toBe(true)
  })

  it('refuses trashing or deleting a batch that holds the actor', () => {
    expect(User.refuseSelfTrash(['b', 'a'], 'a').value).toEqual({
      code: 'USER_CANNOT_TRASH_SELF',
    })
    expect(User.refuseSelfTrash(['b'], 'a').isRight()).toBe(true)
    expect(User.refuseSelfDelete(['a'], 'a').value).toEqual({
      code: 'USER_CANNOT_DELETE_SELF',
    })
    expect(User.refuseSelfDelete(['b'], 'a').isRight()).toBe(true)
  })

  it('takes the actor out of a status batch', () => {
    expect(User.othersThan(['a', 'b', 'c'], 'b')).toEqual(['a', 'c'])
  })
})

describe('User.touchesCredentials', () => {
  it('counts only what really changes', () => {
    const user = born()

    expect(
      user.touchesCredentials({
        email: 'ana@example.com',
        status: USER_STATUS.ACTIVE,
      }),
    ).toBe(false)
    expect(user.touchesCredentials({ password: 'x' })).toBe(true)
    expect(user.touchesCredentials({ email: 'outra@example.com' })).toBe(true)
    expect(user.touchesCredentials({ status: USER_STATUS.INACTIVE })).toBe(true)
  })
})

describe('User.noticeableChanges', () => {
  it('tells nothing when the form sends back the stored values', () => {
    expect(
      born().noticeableChanges({
        email: 'ana@example.com',
        status: USER_STATUS.ACTIVE,
      }),
    ).toEqual([])
  })

  it('tells a new password, a new e-mail and a new status, in order', () => {
    expect(
      born().noticeableChanges({
        password: 'secret',
        email: 'ana@new.example.com',
        status: USER_STATUS.INACTIVE,
      }),
    ).toEqual([
      { kind: 'PASSWORD' },
      { kind: 'EMAIL', email: 'ana@new.example.com' },
      { kind: 'STATUS', status: USER_STATUS.INACTIVE },
    ])
  })
})

describe('User.update', () => {
  it('replaces what comes and keeps the rest, without ending sessions', () => {
    const user = born()

    user.update({ name: 'Ana Maria', groups: ['group-3'] })

    expect(user.snapshot()).toMatchObject({
      name: 'Ana Maria',
      email: 'ana@example.com',
      group: 'group-1',
      groups: ['group-3'],
      sessionVersion: 0,
    })
  })

  it('disabling ends the sessions; enabling does not', () => {
    const user = born()

    user.update({ status: USER_STATUS.INACTIVE })
    expect(user.snapshot().sessionVersion).toBe(1)

    user.update({ status: USER_STATUS.INACTIVE })
    expect(user.snapshot().sessionVersion).toBe(1)

    user.update({ status: USER_STATUS.ACTIVE })
    expect(user.snapshot().sessionVersion).toBe(1)
  })

  it('a new password with the deactivation ends the sessions once', () => {
    const user = born()

    user.update({ status: USER_STATUS.INACTIVE, password: 'hash:new' })

    expect(user.snapshot()).toMatchObject({
      password: 'hash:new',
      status: USER_STATUS.INACTIVE,
      sessionVersion: 1,
    })
  })
})

describe('User.editProfile', () => {
  it('a new e-mail ends the sessions; the same e-mail does not', () => {
    const user = born()

    user.editProfile({ name: 'Ana', email: 'ana@example.com' })
    expect(user.snapshot().sessionVersion).toBe(0)

    user.editProfile({
      name: 'Ana',
      email: 'nova@example.com',
      notificationsEnabled: false,
    })
    expect(user.snapshot()).toMatchObject({
      email: 'nova@example.com',
      notificationsEnabled: false,
      sessionVersion: 1,
    })
  })

  it('a new e-mail with a new password ends the sessions once', () => {
    const user = born()

    user.editProfile({
      name: 'Ana',
      email: 'nova@example.com',
      password: 'hash:new',
    })

    expect(user.snapshot()).toMatchObject({
      password: 'hash:new',
      sessionVersion: 1,
    })
  })

  it('a new language is kept without ending the sessions; absent keeps it', () => {
    const user = born()

    user.editProfile({ name: 'Ana', email: 'ana@example.com', locale: 'es' })
    user.editProfile({ name: 'Ana', email: 'ana@example.com' })

    expect(user.locale).toBe('es')
    expect(user.snapshot().sessionVersion).toBe(0)
  })
})

describe('User trash', () => {
  it('goes to the trash ending the sessions, once', () => {
    const user = born()

    expect(user.trash(AT).isRight()).toBe(true)
    expect(user.snapshot()).toMatchObject({
      trashed: true,
      trashedAt: AT,
      sessionVersion: 1,
    })

    expect(user.trash(AT).value).toEqual({ code: 'USER_ALREADY_TRASHED' })
    expect(user.snapshot().sessionVersion).toBe(1)
  })

  it('comes back from the trash only from it', () => {
    const user = born()
    expect(user.restoreFromTrash().value).toEqual({ code: 'USER_NOT_TRASHED' })

    user.trash(AT)

    expect(user.restoreFromTrash().isRight()).toBe(true)
    expect(user.snapshot()).toMatchObject({ trashed: false, trashedAt: null })
  })

  it('is deleted for good only from the trash', () => {
    const user = born()
    expect(user.ensurePurgeable().value).toEqual({ code: 'USER_NOT_TRASHED' })

    user.trash(AT)

    expect(user.ensurePurgeable().isRight()).toBe(true)
  })
})

describe('User.restore', () => {
  it('rehydrates without sharing the groups by reference', () => {
    const state = { ...born().snapshot(), groups: ['group-2'] }
    const user = User.restore(state)

    state.groups.push('group-9')

    expect(user.snapshot().groups).toEqual(['group-2'])
  })
})

describe('User metadata', () => {
  it('is born with the metadata it receives, or none', () => {
    expect(born().snapshot().metadata).toEqual({})
    expect(
      born({ metadata: { dados: { cpf: '1' } } }).snapshot().metadata,
    ).toEqual({ dados: { cpf: '1' } })
  })

  it('replaces the values without sharing them by reference or ending sessions', () => {
    const user = born()
    const values = { dados: { departamento: 'RH' } }

    user.changeMetadata(values)
    values.dados.departamento = 'TI'

    expect(user.snapshot().metadata).toEqual({ dados: { departamento: 'RH' } })
    expect(user.snapshot().sessionVersion).toBe(0)
  })
})
