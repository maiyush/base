import type { Base, Merge } from '@lowcodejs/shared'
import type { ObjectId } from 'mongodb'

import type { MessageKey } from '#core/i18n'

import type { FieldSuggestion, PlanTable } from './plan.types'

/**
 * IR: intermediate representation of the SOURCE installation's metadata.
 *
 * Every old installation, whatever the version, is normalized to these
 * types before any other layer touches it. Diff, auto-match,
 * dry-run and apply speak ONLY this vocabulary; none of them knows that an old
 * version exists.
 */

/** Option of a selection field at the source. The `id` is what is stored on the row. */
export type SourceFieldOption = {
  id: string
  label: string
}

/**
 * Capability vector of the source installation.
 *
 * There is no `schemaVersion` in Table nor in Field,
 * so there is no version number to read. What can be observed is what the
 * installation has already migrated, and that is what the introspection needs.
 */
export type SourceCapabilities = {
  /** A `workspaces` collection exists (multi-tenant installation). */
  hasWorkspaces: boolean
  /** The dynamic collections live outside the system database (migration 01). */
  hasSeparateDataDatabase: boolean
  /** `table.permissions` + `table.members` in place of the legacy fields. */
  hasNewPermissions: boolean
  /** A `relationship-definitions` collection exists (migrations 14 to 18). */
  hasRelationshipDefinitions: boolean
  /** `MIGRATION_*` markers found in the singleton Setting. */
  migrationMarkers: string[]
  /**
   * The source's data tables live in Postgres (`DATA_DRIVER`). The reader
   * only knows Mongo: without this signal the import read zero rows and
   * ended "completed".
   */
  hasPostgresData?: boolean
}

/**
 * Reason why a source field cannot be imported in this version.
 * `null` means importable.
 */
export type SourceFieldUnsupported =
  | 'RELATIONSHIP_OUT_OF_SCOPE'
  | 'FILE_OUT_OF_SCOPE'
  | 'FIELD_GROUP_OUT_OF_SCOPE'
  | 'NATIVE_FIELD'
  | 'DISPLAY_ONLY'

/**
 * Why the field left the import, by catalog key: the screen receives
 * the sentence in the requester's language.
 *
 * It lives here, next to the code it describes: the mapping screen and the
 * compatibility matrix showed the SAME text declared twice, and editing only one
 * of the two slipped through.
 */
export const UNSUPPORTED_REASON: Record<SourceFieldUnsupported, MessageKey> = {
  RELATIONSHIP_OUT_OF_SCOPE: 'ext_core.ii_relationship_out_of_scope',
  FILE_OUT_OF_SCOPE: 'ext_core.ii_file_out_of_scope',
  FIELD_GROUP_OUT_OF_SCOPE: 'ext_core.ii_field_group_out_of_scope',
  NATIVE_FIELD: 'ext_core.ii_native_field',
  DISPLAY_ONLY: 'ext_core.ii_display_only',
}

export type SourceField = {
  id: string
  name: string
  slug: string
  type: string
  format: string | null
  multiple: boolean
  required: boolean
  native: boolean
  /** Present only on selection fields (DROPDOWN, CATEGORY). */
  options: SourceFieldOption[] | null
  /**
   * Slug of the pointed table, when the field is a relation.
   *
   * The relation value is not imported in this version, but the **edge** is real and
   * decides the order in which the tables are created. Reading it now is what makes the
   * apply's topological sort really exist, instead of being a graph that is
   * always empty waiting for a future version.
   */
  relationTargetSlug: string | null
  unsupported: SourceFieldUnsupported | null
}

/** Table header: enough for the selection screen, without the fields. */
export type SourceTableSummary = {
  id: string
  name: string
  slug: string
  description: string | null
  /** Literal name of the dynamic collection; on the platform it is always the slug. */
  collection: string
  fieldCount: number
  rowCount: number
}

/** Sample of real values from the first records, by field slug. */
export type SourceFieldSample = {
  slug: string
  values: unknown[]
}

export type SourceTable = Merge<
  SourceTableSummary,
  {
    fields: SourceField[]
    samples: SourceFieldSample[]
  }
>

/** Everything needed to reach a source. It carries the credential. */
export type SourceDescriptor = {
  url: string
  systemDatabase: string
  dataDatabase: string | null
  capabilities: SourceCapabilities
}

/** Source connection, already without the URL; it never leaves the backend. */
export type ImportConnectionView = {
  _id: string
  name: string
  systemDatabase: string
  dataDatabase: string | null
  capabilities: SourceCapabilities | null
  lastTestedAt: string | null
  createdAt: string
  updatedAt: string
}

// ── Documents stored by the tool ────────────────────────────────

/** Saved connection to a legacy installation. `url` carries a credential: `hidden`. */
export type ImportConnection = Merge<
  Base,
  {
    name: string
    url: string
    systemDatabase: string
    dataDatabase: string | null
    capabilities: SourceCapabilities | null
    lastTestedAt: Date | null
    /** Who registered it: the source connection and credential belong to whoever created them. */
    owner: string | null
  }
>

/** The connection as the collection returns it (`collection().findOne`). */
export type ImportConnectionDocument = Merge<
  Omit<ImportConnection, '_id' | 'owner'>,
  { _id: ObjectId; owner: ObjectId | null }
>

/** The import plan: which tables, to where, and the auto-match suggestions. */
export type ImportPlan = Merge<
  Base,
  {
    sourceConnectionId: string
    targetWorkspace: string | null
    mode: 'merge'
    errorThreshold: number
    /** `mixed` in the database; the shape is guaranteed at the edge by the validator. */
    tables: PlanTable[]
    suggestions: Record<string, FieldSuggestion[]>
    /** Who created it: only they read, edit, simulate and apply the plan. */
    owner: string | null
  }
>

export type ImportJobFailure = {
  table: string
  sourceId: string | null
  field: string | null
  message: string
}

/** The execution of a plan, with the progress the screen follows. */
export type ImportJob = Merge<
  Base,
  {
    planId: string
    userId: string
    status: 'queued' | 'running' | 'completed' | 'failed'
    phase: string
    currentTable: string | null
    processed: number
    total: number
    imported: number
    tablesCreated: string[]
    fieldsCreated: string[]
    failures: ImportJobFailure[]
    errorCount: number
    startedAt: Date | null
    finishedAt: Date | null
  }
>

/** Estado mutavel do job durante a execucao, gravado periodicamente. */
export type RunState = {
  jobId: string
  userId: string
  errorThreshold: number
  processed: number
  imported: number
  errorCount: number
  errors: ImportJobFailure[]
  tablesCreated: string[]
  fieldsCreated: string[]
}
