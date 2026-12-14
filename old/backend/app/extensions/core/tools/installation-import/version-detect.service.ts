import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'

import type { SourceCapabilities } from './ir.types'
import type { SourceDocument } from './source-reader.contract'
import { SourceReaderContract } from './source-reader.contract'

export type VersionDetectInput = {
  url: string
  systemDatabase: string
  /** Given by the operator when the source already separates the data database. */
  dataDatabase?: string | null
}

/** Colecoes cuja simples existencia data a instalacao. */
const WORKSPACES_COLLECTION = 'workspaces'
const RELATIONSHIP_DEFINITIONS_COLLECTION = 'relationship-definitions'
const TABLES_COLLECTION = 'tables'
const SETTINGS_COLLECTION = 'settings'

/** How many tables are enough to decide where the dynamic collections live. */
const TABLE_PROBE_LIMIT = 20

const MIGRATION_MARKER_PREFIX = 'MIGRATION_'

/**
 * Finds out what the source installation has already migrated.
 *
 * It does not return a version number because there is none: neither Table nor Field has
 * `schemaVersion`, and Mongoose's `__v` counts document revisions, not
 * schema format. What remains is observing the
 * database itself, and the capability vector is more useful than a number, because
 * real installations stop halfway through the migration queue.
 */
@Service()
export default class MongoVersionDetectService {
  constructor(private readonly reader: SourceReaderContract) {}

  /**
   * Before migration 01 the dynamic collections lived in the system
   * database itself. The signal is direct: if there are tables and no `table.slug` shows up
   * as a collection here, the data is in another database.
   */
  private detectSeparateDataDatabase(
    tableSlugs: string[],
    collections: string[],
  ): boolean {
    if (tableSlugs.length === 0) return false

    const present = new Set(collections)
    return !tableSlugs.some((slug) => present.has(slug))
  }

  /**
   * Each idempotent migration stamps a marker on the singleton Setting. Reading
   * those markers is the most precise signal of how far the source migrated, much
   * better than inferring from the shape of a sampled document.
   */
  private async readMigrationMarkers(
    collections: string[],
    read: (collection: string) => Promise<SourceDocument | null>,
  ): Promise<string[]> {
    if (!collections.includes(SETTINGS_COLLECTION)) return []

    const setting = await read(SETTINGS_COLLECTION)
    if (!setting) return []

    return Object.keys(setting)
      .filter((key) => key.startsWith(MIGRATION_MARKER_PREFIX))
      .sort()
  }

  async detect(
    t: Translate,
    payload: VersionDetectInput,
  ): Promise<SourceCapabilities> {
    const handle = await this.reader.open(
      t,
      payload.url,
      payload.systemDatabase,
    )
    const collections = await handle.listCollections()

    const tableSlugs: string[] = []
    let hasNewPermissions = false

    if (collections.includes(TABLES_COLLECTION)) {
      const tables = await handle.find(
        TABLES_COLLECTION,
        {},
        { limit: TABLE_PROBE_LIMIT, projection: { slug: 1, permissions: 1 } },
      )

      for (const table of tables) {
        if (typeof table.slug === 'string') tableSlugs.push(table.slug)
      }

      // `permissions` only exists after the rewrite of the permission model; what
      // came before used `visibility`/`collaboration`/`administrators`.
      hasNewPermissions = tables.some(
        (table) =>
          table.permissions !== undefined && table.permissions !== null,
      )
    }

    const migrationMarkers = await this.readMigrationMarkers(
      collections,
      (collection) => handle.findOne(collection),
    )

    let hasPostgresData = false
    if (collections.includes(SETTINGS_COLLECTION)) {
      const postgres = await handle.findOne(SETTINGS_COLLECTION, {
        DATA_DRIVER: 'postgres',
      })
      hasPostgresData = postgres !== null
    }

    return {
      hasPostgresData,
      hasWorkspaces: collections.includes(WORKSPACES_COLLECTION),
      hasSeparateDataDatabase: this.detectSeparateDataDatabase(
        tableSlugs,
        collections,
      ),
      hasNewPermissions,
      hasRelationshipDefinitions: collections.includes(
        RELATIONSHIP_DEFINITIONS_COLLECTION,
      ),
      migrationMarkers,
    }
  }
}
