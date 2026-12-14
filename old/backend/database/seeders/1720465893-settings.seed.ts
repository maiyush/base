import { ROLE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import SettingMongoRepository from '#repositories/setting/setting.mongo.repository'
import type { SettingRepository } from '#repositories/setting/setting.repository'
import UserMongoRepository from '#repositories/user/user.mongo.repository'
import type { UserRepository } from '#repositories/user/user.repository'
import UserGroupMongoRepository from '#repositories/user-group/user-group.mongo.repository'
import type { UserGroupRepository } from '#repositories/user-group/user-group.repository'

import { TaskLogger } from '../runners/task-logger'

export default async function Seed(): Promise<void> {
  const users = getInstanceByToken<UserRepository>(UserMongoRepository)
  const userGroups = getInstanceByToken<UserGroupRepository>(
    UserGroupMongoRepository,
  )
  const settings = getInstanceByToken<SettingRepository>(SettingMongoRepository)
  // The MASTER that matters is the **installation** one. A seeder runs without a filter, and
  // since workspaces exist there is one MASTER copy per workspace
  // (`WorkspaceService.ensureSystemGroups`): without scope the `findOne` could
  // return the copy of any workspace, the `exists` below would give `false` and
  // `SETUP_COMPLETED` would never be written — the whole installation went back to the
  // Setup Wizard. Same care as the demo and default workspace seeders.
  const masterGroup = await TenantScope.runInInstallationScope(() =>
    userGroups.findIdBySlug(ROLE.MASTER),
  )

  let hasMaster = false

  if (masterGroup) {
    hasMaster = await users.existsWithMainGroup(masterGroup)
  }

  // Only the installation document (`workspace: null`): an unfiltered upsert
  // could match the configuration of any workspace and write
  // `SETUP_COMPLETED` in the wrong place.
  let detail = ''
  if (hasMaster) {
    // An installation that already has a MASTER finished the setup before the
    // database choice existed: its tables are in Mongo. Only on insert,
    // because the field is immutable -- an existing document was already
    // stamped by migration 60.
    await settings.completeExistingInstallation()
    detail = 'SETUP_COMPLETED (MASTER já existe)'
  } else {
    await settings.ensureInstance()
  }

  new TaskLogger('Configurações').ok(detail)
}
