import { left, right, TABLE_PERMISSION } from '@lowcodejs/shared'
import type {
  Either,
  Table as Entity,
  Merge,
  WorkspaceTableShowPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { OptionalActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  TablePresenter,
  type TableShowView,
} from '#features/workspace/tables/tables.presenter'
import { TableRepository } from '#repositories/table/table.repository'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'

type Response = Either<HTTPException, TableShowView>
type Payload = Merge<WorkspaceTableShowPayload, OptionalActor>

@Service()
export default class WorkspaceTableShowUseCase {
  constructor(
    private readonly permission: PermissionService,
    private readonly users: UserRepository,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Can whoever reads this table see the `methods` code?
   *
   * `methods.{beforeSave,afterSave,onLoad}.code` is a script executed **on the
   * server**. The route has optional authentication, and Fastify's serialization
   * cuts nothing -- `response.ts` documents that the registry `omit`
   * only describes the contract, because the object comes out with
   * `additionalProperties: true`. That is: the whole code went to anyone
   * who opened a public table, including a visitor without a session.
   *
   * The criterion is being able to edit the table, and not being able to see it: whoever edits is the
   * only one who needs the field -- the fields screen returns `methods` on the `PUT`
   * so as not to delete it, and the update validator requires it.
   */
  private async canReadMethods(
    table: Entity,
    payload: Payload,
  ): Promise<boolean> {
    if (!payload.actor) return false

    const user = await this.users.findActiveView(payload.actor.id)

    const access = await this.permission.authorize({
      table,
      userId: payload.actor.id,
      userRole: payload.actor.roles[0],
      user,
      requiredPermission: TABLE_PERMISSION.UPDATE_TABLE,
      httpMethod: 'PUT',
    })
    return access.allowed
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const table = await this.tables.detailBySlug(payload.slug)

      if (!table)
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )

      const canManage = await this.canReadMethods(table, payload)

      // A table in the trash only for whoever administers it: its detail is where
      // "Restaurar" and "Excluir permanentemente" are, and with the 404 from before
      // both actions were unreachable (FE-024). For the others it stays
      // not found, like its rows.
      if (table.trashed && !canManage)
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )

      // A public table read by a visitor without a session: the owner e-mail is not
      // public data. Whoever has a session receives the whole ref (the members screen
      // and the owner picker use the e-mail).
      return right(
        TablePresenter.show(table, { canManage, anonymous: !payload.actor }),
      )
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/tables > show][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_SHOW_ERROR',
        ),
      )
    }
  }
}
