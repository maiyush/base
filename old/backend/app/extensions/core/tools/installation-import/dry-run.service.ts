import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { ObjectIds } from '#repositories/shared/object-id'

import { parseSourceFilter } from './_shared.source'
import type { SourceDescriptor } from './ir.types'
import MongoPlanResolverService from './plan-resolver.service'
import type { ResolvedPlanTable } from './plan-resolver.service'
import type { PlanIssue } from './plan-resolver.service'
import type { CompatStatus } from './plan.types'
import type { SourceDocument } from './source-reader.contract'
import { SourceReaderContract } from './source-reader.contract'
import ImportValueTransformService from './value-transform.service'

export type DryRunFieldResult = {
  source: string
  target: string
  original: unknown
  transformed: unknown
  status: CompatStatus
  reason: string | null
}

export type DryRunRow = {
  /** `_id` of the record at the source, the apply's idempotency key. */
  sourceId: string
  status: CompatStatus
  fields: DryRunFieldResult[]
}

export type DryRunSummary = {
  ok: number
  warning: number
  error: number
}

export type DryRunTableResult = {
  source: string
  target: string
  /** `true` when the table is still going to be created at the target. */
  willCreateTable: boolean
  willCreateFields: string[]
  totalRows: number
  sampled: number
  rows: DryRunRow[]
  summary: DryRunSummary
}

export type DryRunReport = {
  planId: string
  /** Empty means an executable plan. Non-empty, the apply refuses. */
  issues: PlanIssue[]
  tables: DryRunTableResult[]
  summary: DryRunSummary
}

/** The worst status among the fields of a row rules the row status. */
const STATUS_WEIGHT: Record<CompatStatus, number> = {
  ok: 0,
  warning: 1,
  error: 2,
}

/**
 * Runs the plan against the first N records **without storing anything**.
 *
 * The product is the pair (original value, transformed value) with a per-field status:
 * the operator looks at the real data before letting the job run over 12 thousand
 * rows. It uses exactly the same resolver and the same transform as the apply; if the
 * preview and the execution could diverge, the preview would be useless.
 */
@Service()
export default class ImportDryRunService {
  constructor(
    private readonly resolver: MongoPlanResolverService,
    private readonly reader: SourceReaderContract,
    private readonly transform: ImportValueTransformService,
  ) {}

  private emptySummary(): DryRunSummary {
    return { ok: 0, warning: 0, error: 0 }
  }

  private count(summary: DryRunSummary, status: CompatStatus): void {
    summary[status] += 1
  }

  private worst(current: CompatStatus, candidate: CompatStatus): CompatStatus {
    if (STATUS_WEIGHT[candidate] > STATUS_WEIGHT[current]) return candidate
    return current
  }

  private runRow(
    t: Translate,
    table: ResolvedPlanTable,
    sourceTypeBySlug: Map<string, string>,
    document: SourceDocument,
    summary: DryRunSummary,
  ): DryRunRow {
    const fields: DryRunFieldResult[] = []
    let status: CompatStatus = 'ok'

    for (const mapping of table.mappings) {
      const original = document[mapping.sourceSlug] ?? null

      const outcome = this.transform.apply({
        raw: original,
        sourceType: sourceTypeBySlug.get(mapping.sourceSlug) ?? '',
        target: mapping.target,
        valueMap: mapping.valueMap,
        transform: mapping.transform,
      })

      fields.push({
        source: mapping.sourceSlug,
        target: mapping.targetSlug,
        original,
        transformed: outcome.value,
        status: outcome.status,
        reason: outcome.reason && t(outcome.reason),
      })

      this.count(summary, outcome.status)
      status = this.worst(status, outcome.status)
    }

    return {
      sourceId: ObjectIds.idOfOrNull(document._id) ?? '',
      status,
      fields,
    }
  }

  private fieldsToCreate(table: ResolvedPlanTable): string[] {
    return table.mappings
      .filter((mapping) => mapping.create)
      .map((mapping) => mapping.targetSlug)
  }

  private async runTable(
    t: Translate,
    table: ResolvedPlanTable,
    source: SourceDescriptor,
    limit: number,
    summary: DryRunSummary,
  ): Promise<DryRunTableResult> {
    const collection = table.planTable.source.collection
    const filter = parseSourceFilter(table.planTable.filter)

    const data = await this.reader.openData(t, source)

    const totalRows = await data.countDocuments(collection, filter)
    const documents = await data.find(collection, filter, { limit })

    const sourceTypeBySlug = new Map(
      table.sourceTable.fields.map((field) => [field.slug, field.type]),
    )

    const tableSummary = this.emptySummary()
    const rows: DryRunRow[] = []

    for (const document of documents) {
      rows.push(this.runRow(t, table, sourceTypeBySlug, document, tableSummary))
    }

    summary.ok += tableSummary.ok
    summary.warning += tableSummary.warning
    summary.error += tableSummary.error

    return {
      source: table.planTable.source.slug,
      target: table.targetTableName,
      willCreateTable: table.targetTableId === null,
      willCreateFields: this.fieldsToCreate(table),
      totalRows,
      sampled: rows.length,
      rows,
      summary: tableSummary,
    }
  }

  async run(
    t: Translate,
    planId: string,
    ownerId: string,
    limit: number,
  ): Promise<DryRunReport | null> {
    const resolved = await this.resolver.resolve(t, planId, ownerId)
    if (!resolved) return null

    const summary = this.emptySummary()
    const tables: DryRunTableResult[] = []

    // A plan with a structural problem does not run: returning transformed rows
    // here would give the impression that the apply would pass.
    if (resolved.issues.length > 0) {
      return { planId, issues: resolved.issues, tables, summary }
    }

    for (const table of resolved.tables) {
      // The `table` phase creates only the definition and `table+fields` only the fields;
      // neither of them touches records, so there is nothing to preview.
      if (table.planTable.scope !== 'full') {
        tables.push({
          source: table.planTable.source.slug,
          target: table.targetTableName,
          willCreateTable: table.targetTableId === null,
          willCreateFields: this.fieldsToCreate(table),
          totalRows: 0,
          sampled: 0,
          rows: [],
          summary: this.emptySummary(),
        })
        continue
      }

      tables.push(
        await this.runTable(t, table, resolved.source, limit, summary),
      )
    }

    return { planId, issues: [], tables, summary }
  }
}
