import type { Permission as PermissionRecord } from '@lowcodejs/shared'

import type { Permission } from '#domain/permission/permission.entity'

/**
 * The permission catalog of the installation (`domain.md` §5). Not scoped:
 * every workspace grants from the same catalog. Every read leaves the trash
 * out.
 */
export abstract class PermissionRepository {
  /** Writes the catalog by slug: texts follow the code, the rest is kept. */
  abstract syncCatalog(permissions: ReadonlyArray<Permission>): Promise<void>

  /** Every live permission, by name: what a group form offers. */
  abstract listActive(): Promise<PermissionRecord[]>

  /** The live ids among `ids`: a reference to anything else is unknown. */
  abstract activeIdsAmong(ids: ReadonlyArray<string>): Promise<Set<string>>

  /** The slugs of the live permissions among `ids`. */
  abstract slugsOfActive(ids: ReadonlyArray<string>): Promise<string[]>

  /** The id of every live permission, by slug. */
  abstract activeIdsBySlug(): Promise<Map<string, string>>
}
