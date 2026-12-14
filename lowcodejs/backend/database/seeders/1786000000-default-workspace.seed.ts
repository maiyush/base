import { ROLE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import UserMongoRepository from '#repositories/user/user.mongo.repository'
import type { UserRepository } from '#repositories/user/user.repository'
import UserGroupMongoRepository from '#repositories/user-group/user-group.mongo.repository'
import type { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import WorkspaceMongoRepository from '#repositories/workspace/workspace.mongo.repository'
import type { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import SettingService from '#services/setting/setting.service'
import SlugService from '#services/slug/slug.service'
import WorkspaceService from '#services/workspace/workspace.service'

import { TaskLogger } from '../runners/task-logger'

/**
 * Ensures the installation's **default** workspace.
 *
 * It is normally born in one of the two previous paths: migration 36, which
 * converts an installation that already existed, or the Setup Wizard `name` step, on a
 * new installation. This seeder is the net: it covers the installation where the migration
 * was a no-op (no user at the time it ran) and the wizard failed to create the
 * workspace. The call over there tolerates errors on purpose, so it does not bring down
 * the setup.
 *
 * Runs **after** the permission and group seeders (higher timestamp), which are
 * a prerequisite: `provision` materializes the workspace's system groups from
 * the already seeded permissions.
 *
 * `SlugService` comes in through `new`, not through the container: it is pure (constructor
 * without arguments), and a seeder is the documented `new` exemption in `database/`.
 */
export default async function Seed(): Promise<void> {
  const users = getInstanceByToken<UserRepository>(UserMongoRepository)
  const userGroups = getInstanceByToken<UserGroupRepository>(
    UserGroupMongoRepository,
  )
  const logger = new TaskLogger('Ambiente padrão')
  const settings = getInstanceByToken<SettingService>(SettingService)
  const workspaces = getInstanceByToken<WorkspaceRepository>(
    WorkspaceMongoRepository,
  )

  const existing = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
    workspaces.findDefault(),
  )

  if (existing) {
    logger.ok(`ambiente padrão já existe: ${existing.slug}`)
    return
  }

  // The Master group is the installation one: a workspace Master has no authority
  // to own the installation's default workspace.
  const master = await TenantScope.runInInstallationScope(() =>
    userGroups.findActiveIdBySlug(ROLE.MASTER),
  )

  if (!master) {
    logger.noop('grupo Master ausente: o seeder de grupos cria')
    return
  }

  const ownerId = await users.firstIdWithMainGroup(master)

  if (!ownerId) {
    logger.noop('sem usuário MASTER: aguardando o Setup Wizard')
    return
  }

  // The default workspace inherits the installation's identity: the name the operator
  // gave in the wizard becomes the workspace name, and the slug comes from it.
  // Through the entity: an old Setting without `SYSTEM_NAME` written gets the
  // definition default (`LowCodeJs`), as Mongoose gave when hydrating — read raw
  // the workspace was born 'Padrão'.
  const setting = await settings.instance()
  const name = setting?.SYSTEM_NAME?.trim() || 'Padrão'

  const taken = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
    workspaces.slugs(),
  )

  const slugService = getInstanceByToken<SlugService>(SlugService)
  const workspaceService =
    getInstanceByToken<WorkspaceService>(WorkspaceService)

  const workspace = await workspaceService.ensureDefault({
    owner: ownerId,
    name,
    slug: slugService.unique(name, taken, 'default'),
  })

  if (!workspace) {
    logger.ok('instalação já tem ambiente padrão')
    return
  }

  logger.ok(`ambiente padrão "${workspace.name}" (${workspace.slug}) criado`)
}
