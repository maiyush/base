import type { Actor, InstallationImportPlanUpdateBody } from '@lowcodejs/shared'
import { TABLE_PERMISSION } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type {
  MigrationPlanView,
  PlanTable,
  PlanTableTargetChoice,
} from '#extensions/core/tools/installation-import/plan.types'
import { tableIdDenialException } from '#extensions/core/tools/installation-import/plans/_shared.plan-refusal'
import { ImportPlanRepository } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.repository'
import type { PlanPatch } from '#extensions/core/tools/installation-import/repositories/import-plan/import-plan.repository'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'

type Payload = {
  readonly id: string
  readonly body: InstallationImportPlanUpdateBody
  readonly actor: Actor
}
type Response = Either<HTTPException, MigrationPlanView>

/**
 * Stores the pairing the user adjusted on the mapping screen.
 *
 * The `suggestions` are **not** touched: they record what auto-match
 * proposed, and keep serving the screen to show where each row came from and
 * with what confidence, even after the user disagrees.
 */
@Service()
export default class InstallationImportPlanUpdateUseCase {
  constructor(
    private readonly store: ImportPlanRepository,
    private readonly permission: PermissionService,
    private readonly i18n: I18nService,
  ) {}

  /**
   * The body's `target` was not checked -- only the `source`. `{ id: <_id of the
   * victim table> }` passed, and the apply created fields and wrote rows
   * in it. Each cited id goes through the same decision `POST /plans` applies
   * when it builds the list of possible targets.
   */
  private async denyForeignTargets(
    t: Translate,
    payload: Payload,
  ): Promise<HTTPException | null> {
    for (const table of payload.body.tables ?? []) {
      const target: PlanTableTargetChoice = table.target
      if (target.id === undefined) continue

      const required = [
        TABLE_PERMISSION.CREATE_FIELD,
        TABLE_PERMISSION.CREATE_ROW,
      ]

      for (const requiredPermission of required) {
        const access = await this.permission.accessToTableId({
          tableId: target.id,
          requiredPermission,
          userId: payload.actor.id,
          httpMethod: 'PATCH',
        })
        if (access.isLeft()) return tableIdDenialException(t, access.value)
      }
    }

    return null
  }

  /**
   * The first table of the body whose `source` does not match what the plan
   * stored, or `null` when every table sent points to the same
   * collection the introspection resolved.
   *
   * `source.collection` arrived as a free string and went straight to the source
   * driver. Pointing the plan at `users` and asking for the dry-run returned the
   * raw documents of the source installation -- password hashes included. The
   * collection is not the client's choice: it is what the introspection stored in the plan
   * for that `source.slug`.
   */
  private foreignSource(
    stored: PlanTable[],
    incoming: InstallationImportPlanUpdateBody['tables'],
  ): string | null {
    if (!incoming) return null

    const collectionBySlug = new Map<string, string>()
    for (const table of stored) {
      collectionBySlug.set(table.source.slug, table.source.collection)
    }

    for (const table of incoming) {
      const known = collectionBySlug.get(table.source.slug)
      if (known !== table.source.collection) return table.source.slug
    }

    return null
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const current = await this.store.view(payload.id, payload.actor.id)
      if (!current) {
        return left(
          HTTPException.NotFound(
            t('ext_core.import_plan_not_found'),
            'IMPORT_PLAN_NOT_FOUND',
          ),
        )
      }

      const foreign = this.foreignSource(current.tables, payload.body.tables)
      if (foreign) {
        return left(
          HTTPException.BadRequest(
            t('ext_core.import_plan_source_mismatch'),
            'IMPORT_PLAN_SOURCE_MISMATCH',
            { source: foreign },
          ),
        )
      }

      const denied = await this.denyForeignTargets(t, payload)
      if (denied) return left(denied)

      const patch: PlanPatch = {}
      if (payload.body.tables) patch.tables = payload.body.tables
      if (payload.body.errorThreshold !== undefined) {
        patch.errorThreshold = payload.body.errorThreshold
      }

      // Through the store, with the read's owner, trash and environment filter: the
      // direct write to the collection repeated the filter by hand (F7-11).
      const view = await this.store.update(payload.id, payload.actor.id, patch)

      if (!view) {
        return left(
          HTTPException.NotFound(
            t('ext_core.import_plan_not_found'),
            'IMPORT_PLAN_NOT_FOUND',
          ),
        )
      }

      return right(view)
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
