import type { Field, Table } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { ImportPlanRepository } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.repository'
import type { StoredPlan } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.repository'
import { TableRepository } from '#repositories/table/table.repository'

import MongoConnectionStoreService from './connection-store.service'
import { IntrospectionContract } from './introspection.contract'
import type { SourceTable } from './ir.types'
import type { SourceDescriptor } from './ir.types'
import type { PlanTable } from './plan.types'
import type {
  PlanFieldDefinition,
  PlanTableTargetChoice,
  Transform,
} from './plan.types'
import FieldTypeCompatService from './type-compat.service'
import type { TransformTarget } from './value-transform.service'

/** A problem that prevents the plan from running. It blocks the plan, not only the row. */
export type PlanIssue = {
  table: string
  field: string | null
  message: string
}

export type ResolvedFieldMapping = {
  sourceSlug: string
  targetSlug: string
  target: TransformTarget
  valueMap: Record<string, string | null> | null
  transform: Transform | undefined
  /** Definition to create at the target, or `null` if the field already exists there. */
  create: PlanFieldDefinition | null
}

export type ResolvedPlanTable = {
  planTable: PlanTable
  sourceTable: SourceTable
  /** `null` when the table is still going to be created. */
  targetTableId: string | null
  targetTableName: string
  targetTableSlug: string | null
  mappings: ResolvedFieldMapping[]
}

export type ResolvedPlan = {
  plan: StoredPlan
  source: SourceDescriptor
  tables: ResolvedPlanTable[]
  /** Empty means an executable plan. */
  issues: PlanIssue[]
}

/** How many source records enter the sample kept in the IR. */
const RESOLVE_SAMPLE_SIZE = 0

/**
 * Joins the persisted plan with the current state of both sides and validates.
 *
 * It exists because dry-run and apply need exactly the same work: read the
 * source IR, read the target fields, match each mapping with the field
 * that will receive the value, and refuse what does not add up. Duplicating that would be
 * guaranteeing that one day the preview and the execution would disagree, which is the worst
 * possible defect in a preview.
 */
@Service()
export default class MongoPlanResolverService {
  constructor(
    private readonly planStore: ImportPlanRepository,
    private readonly connectionStore: MongoConnectionStoreService,
    private readonly introspection: IntrospectionContract,
    private readonly typeCompat: FieldTypeCompatService,
    private readonly tables: TableRepository,
  ) {}

  private toTarget(field: Field): TransformTarget {
    return {
      type: field.type,
      format: field.format ?? null,
      multiple: Boolean(field.multiple),
      required: Boolean(field.required),
    }
  }

  private async readTargetTable(id: string): Promise<Table | null> {
    return await this.tables.activeDetail(id)
  }

  /**
   * Matches each mapping of the plan with the target field that will receive the
   * value. An `ignore` field does not even show up in the result; rule 7: an unmapped
   * field stays out, without an implicit exception.
   */
  private resolveMappings(
    t: Translate,
    planTable: PlanTable,
    existingFields: Map<string, Field>,
    issues: PlanIssue[],
  ): ResolvedFieldMapping[] {
    const sourceLabel = planTable.source.slug
    const mappings: ResolvedFieldMapping[] = []

    // A field created in this same execution already counts as existing for the
    // following mappings, which is what the `table+fields` phase guarantees.
    const created = new Map<string, TransformTarget>()

    for (const mapping of planTable.fields) {
      if (mapping.action === 'ignore') continue

      if (mapping.action === 'create') {
        const target: TransformTarget = {
          type: mapping.as.type,
          format: mapping.as.format,
          multiple: mapping.as.multiple,
          required: mapping.as.required,
        }

        const existing = existingFields.get(mapping.as.slug)
        if (existing) {
          // The field showed up at the target after the plan was built. It is not
          // an error: the apply is idempotent and syncs instead of blowing up.
          mappings.push({
            sourceSlug: mapping.source,
            targetSlug: mapping.as.slug,
            target: this.toTarget(existing),
            valueMap: planTable.valueMaps?.[mapping.source] ?? null,
            transform: undefined,
            create: null,
          })
          continue
        }

        created.set(mapping.as.slug, target)

        mappings.push({
          sourceSlug: mapping.source,
          targetSlug: mapping.as.slug,
          target,
          // A new field is born with the source's option ids: there is nothing to
          // translate.
          valueMap: null,
          transform: undefined,
          create: mapping.as,
        })
        continue
      }

      const existing = existingFields.get(mapping.target)
      const pending = created.get(mapping.target)

      let target = pending
      if (existing) target = this.toTarget(existing)

      if (!target) {
        issues.push({
          table: sourceLabel,
          field: mapping.source,
          message: t({
            key: 'ext_core.ii_target_field_missing',
            params: { target: mapping.target },
          }),
        })
        continue
      }

      mappings.push({
        sourceSlug: mapping.source,
        targetSlug: mapping.target,
        target,
        valueMap: planTable.valueMaps?.[mapping.source] ?? null,
        transform: mapping.transform,
        create: null,
      })
    }

    return mappings
  }

  /**
   * Validates the type pair of each mapping against the matrix. `error` blocks
   * the whole plan, and it is the only point where that is checked, because auto-match
   * never proposes an incompatible pair: only a hand-edited plan arrives here with
   * one.
   */
  private validateTypes(
    t: Translate,
    sourceTable: SourceTable,
    mappings: ResolvedFieldMapping[],
    issues: PlanIssue[],
  ): void {
    const sourceFields = new Map(
      sourceTable.fields.map((field) => [field.slug, field]),
    )

    for (const mapping of mappings) {
      const sourceField = sourceFields.get(mapping.sourceSlug)

      if (!sourceField) {
        issues.push({
          table: sourceTable.slug,
          field: mapping.sourceSlug,
          message: t({
            key: 'ext_core.ii_source_field_missing',
            params: { field: mapping.sourceSlug },
          }),
        })
        continue
      }

      // A field to create is a copy of the source one: the pair is always compatible with
      // itself, and checking that would only flag the out-of-scope types twice.
      if (mapping.create) continue

      const verdict = this.typeCompat.check(
        sourceField.type,
        mapping.target.type,
      )

      if (verdict.status !== 'error') continue

      issues.push({
        table: sourceTable.slug,
        field: mapping.sourceSlug,
        message: t(verdict.reason ?? 'ext_core.ii_type_unsupported'),
      })
    }
  }

  /** `ownerId`: the plan and the connection are read only among the requester's. */
  async resolve(
    t: Translate,
    planId: string,
    ownerId: string,
  ): Promise<ResolvedPlan | null> {
    const plan = await this.planStore.load(planId, ownerId)
    if (!plan) return null

    const source = await this.connectionStore.resolve(
      plan.sourceConnectionId,
      ownerId,
    )
    if (!source) {
      return {
        plan,
        // Without a connection there is nothing to resolve; the issue explains and the use-case
        // returns 404/400 depending on the case.
        source: {
          url: '',
          systemDatabase: '',
          dataDatabase: null,
          capabilities: {
            hasWorkspaces: false,
            hasSeparateDataDatabase: false,
            hasNewPermissions: false,
            hasRelationshipDefinitions: false,
            migrationMarkers: [],
          },
        },
        tables: [],
        issues: [
          {
            table: t('ext_core.ii_not_informed'),
            field: null,
            message: t('ext_core.ii_connection_gone'),
          },
        ],
      }
    }

    const issues: PlanIssue[] = []
    const tables: ResolvedPlanTable[] = []

    for (const planTable of plan.tables) {
      const sourceTable = await this.introspection.describeTable(
        t,
        source,
        planTable.source.slug,
        RESOLVE_SAMPLE_SIZE,
      )

      if (!sourceTable) {
        issues.push({
          table: planTable.source.slug,
          field: null,
          message: t({
            key: 'ext_core.ii_source_table_gone',
            params: { table: planTable.source.slug },
          }),
        })
        continue
      }

      const existingFields = new Map<string, Field>()
      let targetTableId: string | null = null
      let targetTableName = planTable.source.slug
      let targetTableSlug: string | null = null

      const target: PlanTableTargetChoice = planTable.target
      if (target.id !== undefined) {
        const targetTable = await this.readTargetTable(target.id)

        if (!targetTable) {
          issues.push({
            table: planTable.source.slug,
            field: null,
            message: t('ext_core.ii_target_table_gone'),
          })
          continue
        }

        targetTableId = String(targetTable._id)
        targetTableName = targetTable.name
        targetTableSlug = targetTable.slug

        for (const field of targetTable.fields ?? []) {
          existingFields.set(field.slug, field)
        }
      }

      if (target.create) targetTableName = target.name

      const mappings = this.resolveMappings(
        t,
        planTable,
        existingFields,
        issues,
      )
      this.validateTypes(t, sourceTable, mappings, issues)

      tables.push({
        planTable,
        sourceTable,
        targetTableId,
        targetTableName,
        targetTableSlug,
        mappings,
      })
    }

    return { plan, source, tables, issues }
  }
}
