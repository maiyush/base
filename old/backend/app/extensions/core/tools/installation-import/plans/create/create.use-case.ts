import { TABLE_PERMISSION } from '@lowcodejs/shared'
import type {
  Field,
  Table,
  Merge,
  InstallationImportPlanCreateBody,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import CascadeAutoMatchService from '#extensions/core/tools/installation-import/auto-match.service'
import MongoConnectionStoreService from '#extensions/core/tools/installation-import/connection-store.service'
import type { TargetTableSnapshot } from '#extensions/core/tools/installation-import/diff-plan.service'
import DiffPlanService from '#extensions/core/tools/installation-import/diff-plan.service'
import { IntrospectionContract } from '#extensions/core/tools/installation-import/introspection.contract'
import type { SourceTable } from '#extensions/core/tools/installation-import/ir.types'
import type {
  FieldSuggestion,
  MigrationPlanView,
  PlanTable,
} from '#extensions/core/tools/installation-import/plan.types'
import { ImportPlanRepository } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'

/** How many source records are read to build the plan's sample. */
const PLAN_SAMPLE_SIZE = 5

/**
 * `actor`: who asked. The plan's target is already chosen here -- not only in the
 * `PATCH` -- and `USE_INSTALLATION_IMPORT` is an area capability: it says nothing
 * about WHICH table may receive fields and rows.
 */
type Payload = Merge<InstallationImportPlanCreateBody, WithActor>

type Response = Either<HTTPException, MigrationPlanView>

@Service()
export default class InstallationImportPlanCreateUseCase {
  constructor(
    private readonly store: MongoConnectionStoreService,
    private readonly introspection: IntrospectionContract,
    private readonly diffPlan: DiffPlanService,
    private readonly autoMatch: CascadeAutoMatchService,
    private readonly permission: PermissionService,
    private readonly importPlans: ImportPlanRepository,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Target tables, already in the current workspace's scope:
   * `ScopedCollection` filters on its own, there is no filter to write here.
   *
   * The table the actor cannot write to leaves the list: the apply creates fields
   * in it (rewriting `_schema` and the orders) and writes rows with the native driver.
   * The cut is of the **list**, and not only of the requested `targetTableId`, for two
   * reasons: auto-match would pick a forbidden table on its own, and the response
   * of `POST /plans` carries the snapshot of each table with its fields.
   */
  private async readTargetTables(actorUserId: string): Promise<Table[]> {
    const tables = await this.tables.listActive()
    const allowed: Table[] = []

    for (const table of tables) {
      const fieldAccess = await this.permission.accessToTableId({
        tableId: table._id,
        requiredPermission: TABLE_PERMISSION.CREATE_FIELD,
        userId: actorUserId,
        httpMethod: 'POST',
      })
      if (fieldAccess.isLeft()) continue
      const rowAccess = await this.permission.accessToTableId({
        tableId: table._id,
        requiredPermission: TABLE_PERMISSION.CREATE_ROW,
        userId: actorUserId,
        httpMethod: 'POST',
      })
      if (rowAccess.isLeft()) continue

      allowed.push(table)
    }

    return allowed
  }

  private toSnapshot(table: Table): TargetTableSnapshot {
    const fields = table.fields ?? []

    return {
      id: String(table._id),
      name: table.name,
      slug: table.slug,
      fields: fields.map((field: Field) => ({
        id: String(field._id),
        name: field.name,
        slug: field.slug,
        type: field.type,
        options:
          field.dropdown?.map((option) => ({
            id: option.id,
            label: option.label,
          })) ?? null,
      })),
    }
  }

  /**
   * Resolves the target table of a request row: explicit id, otherwise
   * auto-match by name, otherwise creation.
   */
  private resolveTarget(
    sourceTable: SourceTable,
    requestedId: string | null | undefined,
    snapshots: Map<string, TargetTableSnapshot>,
  ): TargetTableSnapshot | null {
    if (requestedId) return snapshots.get(requestedId) ?? null

    const targets = [...snapshots.values()].map((snapshot) => ({
      key: snapshot.id,
      name: snapshot.name,
      slug: snapshot.slug,
    }))

    const matches = this.autoMatch.matchAll(
      [
        {
          key: sourceTable.slug,
          name: sourceTable.name,
          slug: sourceTable.slug,
        },
      ],
      targets,
    )

    const matched = matches.get(sourceTable.slug)?.target
    if (!matched) return null

    return snapshots.get(matched) ?? null
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    const source = await this.store.resolve(
      payload.sourceConnectionId,
      payload.actor.id,
    )

    if (!source) {
      return left(
        HTTPException.NotFound(
          t('ext_core.import_connection_not_found'),
          'IMPORT_CONNECTION_NOT_FOUND',
        ),
      )
    }

    const targetTables = await this.readTargetTables(payload.actor.id)
    const snapshots = new Map<string, TargetTableSnapshot>()
    for (const table of targetTables) {
      const snapshot = this.toSnapshot(table)
      snapshots.set(snapshot.id, snapshot)
    }

    const tables: PlanTable[] = []
    const suggestions: Record<string, FieldSuggestion[]> = {}

    for (const requested of payload.tables) {
      let sourceTable: SourceTable | null

      try {
        sourceTable = await this.introspection.describeTable(
          t,
          source,
          requested.source,
          PLAN_SAMPLE_SIZE,
        )
      } catch (error) {
        logger.error(
          { err: error },
          '[tools > installation-import][plan][error]',
        )
        return left(
          HTTPException.BadRequest(
            t('ext_core.import_table_read_failed'),
            'IMPORT_INTROSPECTION_FAILED',
          ),
        )
      }

      if (!sourceTable) {
        return left(
          HTTPException.NotFound(
            t({
              key: 'ext_core.import_source_table_named_not_found',
              params: { source: requested.source },
            }),
            'IMPORT_SOURCE_TABLE_NOT_FOUND',
          ),
        )
      }

      // A target id given but non-existent is an operator error, not a reason
      // to create a new table on its own.
      if (requested.targetTableId && !snapshots.has(requested.targetTableId)) {
        return left(
          HTTPException.NotFound(
            t({
              key: 'ext_core.import_target_table_not_found',
              params: { targetTableId: requested.targetTableId },
            }),
            'IMPORT_TARGET_TABLE_NOT_FOUND',
          ),
        )
      }

      const target = this.resolveTarget(
        sourceTable,
        requested.targetTableId,
        snapshots,
      )

      const built = this.diffPlan.buildTable({
        t,
        sourceTable,
        target,
        createName: requested.createName ?? sourceTable.name,
        scope: requested.scope,
        filter: requested.filter ?? null,
      })

      tables.push(built.table)
      suggestions[sourceTable.slug] = built.suggestions
    }

    const workspace = TenantScope.currentWorkspaceScope()

    try {
      const created = await this.importPlans.create({
        sourceConnectionId: payload.sourceConnectionId,
        targetWorkspace: workspace?._id ?? null,
        errorThreshold: payload.errorThreshold,
        tables,
        suggestions,
        owner: payload.actor.id,
      })

      return right({
        _id: created._id,
        sourceConnectionId: payload.sourceConnectionId,
        targetWorkspace: workspace?._id ?? null,
        mode: 'merge',
        errorThreshold: payload.errorThreshold,
        tables,
        suggestions,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[tools > installation-import][plan][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'IMPORT_PLAN_SAVE_ERROR',
        ),
      )
    }
  }
}
