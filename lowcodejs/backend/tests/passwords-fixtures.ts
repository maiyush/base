import type { ServiceMock } from 'fastify-decorators/testing'
import { expect } from 'vitest'

import type { PasswordChannelMemoryRepository } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.memory.repository'
import { PasswordChannelRepository } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.repository'
import type { PasswordEntryMemoryRepository } from '#extensions/apps/modules/passwords/repositories/password-entry/password-entry.memory.repository'
import { PasswordEntryRepository } from '#extensions/apps/modules/passwords/repositories/password-entry/password-entry.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import type { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { SecretCryptoContract } from '#services/secret-crypto/secret-crypto.contract'
import WorkspaceService from '#services/workspace/workspace.service'
import { provide } from '#tests/di-fixtures'
import { settingCrypto } from '#tests/setting-fixtures'

/** The memory repositories a vault action runs over in a unit spec. */
export type PasswordsWorld = {
  readonly users: UserMemoryRepository
  readonly channels: PasswordChannelMemoryRepository
  readonly entries: PasswordEntryMemoryRepository
}

/**
 * The collaborators of every vault action: the memory repositories, the real
 * cipher and the installation plane (no workspace cut on the members).
 */
export function passwordsMocks(world: PasswordsWorld): ServiceMock[] {
  return [
    provide(UserRepository, world.users),
    provide(PasswordChannelRepository, world.channels),
    provide(PasswordEntryRepository, world.entries),
    provide(SecretCryptoContract, settingCrypto()),
    provide(UnitOfWork, new MemoryUnitOfWork()),
    provide(WorkspaceService, {
      currentPlaneMemberIds: (): Promise<null> => Promise.resolve(null),
    }),
  ]
}

/**
 * Two channels of `owner` with no one else in them: the private one does not
 * exist for an outsider (the listing hides it), the public one they see.
 */
export async function outsiderChannels(
  world: PasswordsWorld,
  owner: string,
): Promise<{ readonly privateId: string; readonly publicId: string }> {
  const base = { name: 'Cofre', description: null, owner, members: [owner] }
  const hidden = await world.channels.create({ ...base, private: true })
  const seen = await world.channels.create({ ...base, private: false })
  return { privateId: hidden._id, publicId: seen._id }
}

/**
 * `backend.md` §4.6: the answer on a channel the actor cannot see is exactly
 * the one on a missing channel (status, code and message).
 */
export function expectLikeMissingChannel(
  hidden: { readonly value: unknown },
  missing: { readonly value: unknown },
): void {
  expect(missing.value).toMatchObject({
    status: 404,
    code: 'PASSWORDS_CHANNEL_NOT_FOUND',
  })
  expect(hidden.value).toMatchObject({
    status: 404,
    code: 'PASSWORDS_CHANNEL_NOT_FOUND',
    message: Reflect.get(Object(missing.value), 'message'),
  })
}
