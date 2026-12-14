import { ModelRegistry } from '#core/define-model'
import type { ImportConnection } from '#extensions/core/tools/installation-import/ir.types'

/**
 * The stored shape, for the driver: OpenAPI, indexes, cast and scope.
 *
 * Scoped by the environment in which it was registered: the connection keeps the source's
 * credential, and global it was reachable from any environment (F7-09, decision
 * #52). The plan and the job that use it are already born in the same plane. Migration 80
 * assigns the old connections to the default environment.
 */
export const IMPORT_CONNECTION_MODEL =
  ModelRegistry.defineModel<ImportConnection>({
    name: 'ImportConnection',
    collection: 'import-connections',
    scoped: true,
    softDelete: true,
    fields: {
      name: { kind: 'string', required: true },
      url: { kind: 'string', required: true, hidden: true },
      systemDatabase: { kind: 'string', required: true },
      dataDatabase: { kind: 'string', default: null },
      capabilities: { kind: 'mixed', default: null },
      lastTestedAt: { kind: 'date', default: null },
      owner: { kind: 'objectId', default: null, ref: 'User' },
    },
    indexes: [{ keys: { workspace: 1 } }],
  })
