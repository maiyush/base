import { configureServiceTest } from 'fastify-decorators/testing'

import ConnectionStoreService from '#extensions/core/tools/installation-import/connection-store.service'
import { IntrospectionContract } from '#extensions/core/tools/installation-import/introspection.contract'
import type { IntrospectionFake } from '#extensions/core/tools/installation-import/introspection.fake'
import type {
  ImportConnectionView,
  SourceCapabilities,
} from '#extensions/core/tools/installation-import/ir.types'
import MongoPlanResolverService from '#extensions/core/tools/installation-import/plan-resolver.service'
import type { ImportConnectionMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-connection/import-connection.memory.repository'
import { ImportConnectionRepository } from '#extensions/core/tools/installation-import/repositories/import-connection/import-connection.repository'
import type { ImportPlanMemoryRepository } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.memory.repository'
import { ImportPlanRepository } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.repository'
import FieldTypeCompatService from '#extensions/core/tools/installation-import/type-compat.service'
import type { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { SecretCryptoContract } from '#services/secret-crypto/secret-crypto.contract'
import { provide } from '#tests/di-fixtures'
import { settingCrypto } from '#tests/setting-fixtures'

/** A legacy source on Mongo, in one database, as the detection reports it. */
export const MONGO_SOURCE: SourceCapabilities = {
  hasWorkspaces: false,
  hasSeparateDataDatabase: false,
  hasNewPermissions: true,
  hasRelationshipDefinitions: true,
  migrationMarkers: [],
}

/** The real connection store over `connections` and the real cipher. */
export function connectionStore(
  connections: ImportConnectionMemoryRepository,
): ConnectionStoreService {
  return configureServiceTest({
    service: ConnectionStoreService,
    mocks: [
      provide(ImportConnectionRepository, connections),
      provide(SecretCryptoContract, settingCrypto()),
    ],
  })
}

/**
 * The real plan resolver over the memory plans, the real connection store and
 * the source in memory (`IntrospectionFake`): the legacy Mongo is the only
 * boundary replaced.
 */
export function planResolver(world: {
  readonly plans: ImportPlanMemoryRepository
  readonly connections: ImportConnectionMemoryRepository
  readonly introspection: IntrospectionFake
  readonly tables: TableMemoryRepository
}): MongoPlanResolverService {
  return configureServiceTest({
    service: MongoPlanResolverService,
    mocks: [
      provide(ImportPlanRepository, world.plans),
      provide(ConnectionStoreService, connectionStore(world.connections)),
      provide(IntrospectionContract, world.introspection),
      provide(
        FieldTypeCompatService,
        configureServiceTest({ service: FieldTypeCompatService }),
      ),
      provide(TableRepository, world.tables),
    ],
  })
}

/** A saved connection named `name`, of `owner`. */
export function saveConnection(
  store: ConnectionStoreService,
  name: string,
  owner: string,
): Promise<ImportConnectionView> {
  return store.save({
    name,
    url: 'mongodb://legacy:27017',
    systemDatabase: 'lowcodejs',
    dataDatabase: null,
    capabilities: MONGO_SOURCE,
    owner,
  })
}
