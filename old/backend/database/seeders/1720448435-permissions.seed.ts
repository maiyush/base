import { getInstanceByToken } from 'fastify-decorators'

import { Permission } from '#domain/permission/permission.entity'
import PermissionMongoRepository from '#repositories/permission/permission.mongo.repository'
import type { PermissionRepository } from '#repositories/permission/permission.repository'

import { PERMISSION_SEEDS } from '../data/permissions'
import { TaskLogger } from '../runners/task-logger'

// The data lives in a pure module (`database/data/permissions.ts`), which the
// capability migrations also import without pulling in the DI container.
export {
  PERMISSION_SEEDS,
  type PayloadPermissionSeeder,
} from '../data/permissions'

export default async function Seed(): Promise<void> {
  const permissions = getInstanceByToken<PermissionRepository>(
    PermissionMongoRepository,
  )
  // Upsert by slug, and the document written by a migration without `trashed` (55
  // did that) comes back to the listings: the seed runs on every boot and fixes it.
  await permissions.syncCatalog(
    PERMISSION_SEEDS.map((seed) =>
      Permission.define({
        slug: seed.slug,
        name: seed.name,
        description: seed.description,
      }),
    ),
  )
  new TaskLogger('Permissões').ok()
}
