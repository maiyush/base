import type { Merge } from '@lowcodejs/shared'

/**
 * Mirror of the types the backend returns.
 *
 * Source of truth:
 * `backend/app/extensions/core/tools/installation-import/{ir,plan}.types.ts`.
 *
 * It lives in `lib/`, and not next to the tool in `extensions/`: `queries/` and
 * `mutations/` also use them, and `integrations/` does not import from `extensions/`.
 */

export type CompatStatus = 'ok' | 'warning' | 'error'

/** How many ended up in each status. */
type CompatSummary = Record<CompatStatus, number>

export type SourceCapabilities = {
  hasWorkspaces: boolean
  hasSeparateDataDatabase: boolean
  hasNewPermissions: boolean
  hasRelationshipDefinitions: boolean
  migrationMarkers: Array<string>
}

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

export type SourceTableSummary = {
  id: string
  name: string
  slug: string
  description: string | null
  collection: string
  fieldCount: number
  rowCount: number
}

export type SourceFieldOption = { id: string; label: string }

export type SourceField = {
  id: string
  name: string
  slug: string
  type: string
  format: string | null
  multiple: boolean
  required: boolean
  native: boolean
  options: Array<SourceFieldOption> | null
  relationTargetSlug: string | null
  unsupported: string | null
}

export type SourceFieldSample = { slug: string; values: Array<unknown> }

export type SourceTable = Merge<
  SourceTableSummary,
  {
    fields: Array<SourceField>
    samples: Array<SourceFieldSample>
  }
>

export type FieldDefinition = {
  name: string
  slug: string
  type: string
  format: string | null
  multiple: boolean
  required: boolean
  dropdown: Array<SourceFieldOption> | null
}

export type PlanFieldMapping =
  | { source: string; action: 'map'; target: string }
  | { source: string; action: 'create'; as: FieldDefinition }
  | { source: string; action: 'ignore' }

export type PlanTable = {
  source: { id: string; slug: string; collection: string }
  // `never` on the absent key: `target.id` reads without `in` (no runtime change).
  target:
    { id: string; create?: never } | { create: true; name: string; id?: never }
  scope: 'table' | 'table+fields' | 'full'
  fields: Array<PlanFieldMapping>
  valueMaps?: Record<string, Record<string, string | null>>
  filter?: string | null
}

export type FieldSuggestion = {
  source: string
  target: string | null
  confidence: number
  strategy: 'exact-slug' | 'normalized-name' | 'similarity' | 'unmapped'
  compat: CompatStatus
  reason: string | null
}

export type MigrationPlanView = {
  _id: string
  sourceConnectionId: string
  targetWorkspace: string | null
  mode: 'merge'
  errorThreshold: number
  tables: Array<PlanTable>
  suggestions: Record<string, Array<FieldSuggestion>>
  createdAt: string
  updatedAt: string
}

export type PlanIssue = {
  table: string
  field: string | null
  message: string
}

export type DryRunFieldResult = {
  source: string
  target: string
  original: unknown
  transformed: unknown
  status: CompatStatus
  reason: string | null
}

export type DryRunReport = {
  planId: string
  issues: Array<PlanIssue>
  tables: Array<{
    source: string
    target: string
    willCreateTable: boolean
    willCreateFields: Array<string>
    totalRows: number
    sampled: number
    rows: Array<{
      sourceId: string
      status: CompatStatus
      fields: Array<DryRunFieldResult>
    }>
    summary: CompatSummary
  }>
  summary: CompatSummary
}

export type ImportJobView = {
  _id: string
  planId: string
  status: 'queued' | 'running' | 'completed' | 'failed'
  phase: string
  currentTable: string | null
  processed: number
  total: number
  imported: number
  tablesCreated: Array<string>
  fieldsCreated: Array<string>
  errorCount: number
  errors: Array<{
    table: string
    sourceId: string | null
    field: string | null
    message: string
  }>
  startedAt: string | null
  finishedAt: string | null
}

/** TARGET field offered in the pairing select. */
export type TargetFieldOption = {
  id: string
  name: string
  slug: string
  type: string
  /** Present only on selection fields; feeds the values map. */
  options: Array<SourceFieldOption> | null
}

/** The user's choice for a row of the mapping screen. */
export type RowChoice =
  | { action: 'map'; target: string }
  | { action: 'create' }
  | { action: 'ignore' }
