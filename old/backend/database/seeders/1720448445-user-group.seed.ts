import { getInstanceByToken } from 'fastify-decorators'

import WorkspaceMongoRepository from '#repositories/workspace/workspace.mongo.repository'
import type { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import UserGroupService from '#services/user-group/user-group.service'

import { TaskLogger } from '../runners/task-logger'

/**
 * The 4 system groups are no longer global: each workspace has its own,
 * so a customer can customize permissions without affecting the others. Whoever
 * materializes them is `UserGroupService`, also called on workspace
 * creation. This seeder exists to keep up to date the workspaces that **already**
 * exist, propagating a new capability (`$addToSet`) on each `pnpm seed`.
 *
 * A new installation has no workspace at all at this point (the Setup Wizard has not
 * run yet), so here it becomes a no-op and the groups are born with the workspace.
 */
export default async function Seed(): Promise<void> {
  const logger = new TaskLogger('Grupos de usuários')
  const userGroupService =
    getInstanceByToken<UserGroupService>(UserGroupService)
  const workspaceRepository = getInstanceByToken<WorkspaceRepository>(
    WorkspaceMongoRepository,
  )

  // The installation always has its own, and they are born here: it is the plane where the
  // MASTER account lives and from where the workspaces are created.
  await userGroupService.ensureSystemGroups(null)

  const workspaces = await workspaceRepository.listActive()

  for (const workspace of workspaces) {
    await userGroupService.ensureSystemGroups(workspace.id)
  }

  logger.ok()
}
