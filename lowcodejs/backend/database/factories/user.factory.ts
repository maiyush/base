import crypto from 'node:crypto'

import { USER_STATUS } from '@lowcodejs/shared'
import type { User } from '@lowcodejs/shared'

import { GroupFactory } from './group.factory'

/** User records for the specs. */
export class UserFactory {
  /** A complete active `User`, in the `makeGroup` group, with whatever the case overrides. */
  static readonly makeUser = (overrides: Partial<User> = {}): User => {
    const group = GroupFactory.makeGroup()
    return {
      _id: crypto.randomUUID(),
      name: 'Usuario',
      email: 'usuario@lowcodejs.test',
      password: '',
      status: USER_STATUS.ACTIVE,
      group,
      groups: [group],
      notificationsEnabled: true,
      sessionVersion: 0,
      locale: 'pt-BR',
      metadata: {},
      createdAt: new Date(),
      updatedAt: null,
      trashedAt: null,
      trashed: false,
      ...overrides,
    }
  }
}
