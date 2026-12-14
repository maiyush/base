import { left, right, FIELD_TYPE } from '@lowcodejs/shared'
import type { Either, Row } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { Reaction } from '#domain/reaction/reaction.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowWriteRestrictedException } from '#features/_shared.row-access-refusal'
import type { WorkspaceRowReactionPayload } from '#features/workspace/rows/rows.validator'
import { ReactionRepository } from '#repositories/reaction/reaction.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowEngagementService from '#services/row-engagement/row-engagement.service'
import RowFieldService from '#services/row-field/row-field.service'
import type {
  UserEntryLedger,
  UserEntryPrevious,
} from '#services/row-field/row-field.service'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'

type Response = Either<HTTPException, Row>

type Payload = WorkspaceRowReactionPayload

@Service()
export default class WorkspaceRowReactionUseCase {
  constructor(
    private readonly secrecy: RowSecrecyService,
    private readonly rowEngagement: RowEngagementService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly rowField: RowFieldService,
    private readonly nestedProjection: RowNestedProjectionService,
    private readonly reactions: ReactionRepository,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const table = await this.tables.activeDetailBySlug(payload.slug)

      if (!table)
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )

      // Read decision before any 403/409: a row the actor cannot read answers
      // exactly as a missing one, so the refusals below never confirm it exists.
      const readable = await this.rowAccessGuard.findReadableRow({
        table,
        _id: payload._id,
        actorUserId: payload.actor.id,
        populate: false,
      })

      if (readable.isLeft())
        return left(
          HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
        )
      const row = readable.value

      // `field` comes raw from the body and was stored straight on the row: without this check
      // any slug served to overwrite any field of the record.
      const field = table.fields.find(
        (item) =>
          item.slug === payload.field &&
          item.type === FIELD_TYPE.REACTION &&
          !item.trashed,
      )

      if (!field)
        return left(
          HTTPException.BadRequest(
            t('row.reaction_field_not_found'),
            'REACTION_FIELD_NOT_FOUND',
          ),
        )

      const access = await this.rowAccessGuard.assertCanWrite({
        table,
        row,
        actorUserId: payload.actor.id,
        operation: 'update',
      })
      if (access.isLeft()) {
        return left(rowWriteRestrictedException(t, access.value))
      }

      const updatedRow = await this.rowField.replaceUserEntry({
        table,
        row,
        rowId: payload._id,
        fieldSlug: payload.field,
        entries: this.ledger(payload),
      })

      const transformed = this.rowEngagement.transform(
        updatedRow,
        table.fields,
        payload.actor.id,
      )

      // `transform` does not mask: without this the response carries the bcrypt hash of the
      // PASSWORD field, which the read and write routes already hide.
      this.secrecy.maskRow(transformed, table)

      // The same projection as `show`: the route returns the whole row, so without this
      // a reaction/rating was the read door to the fields the binding
      // hides from that actor.
      return right(
        await this.nestedProjection.projectDetail(transformed, {
          table,
          userId: payload.actor.id,
          isOwner: payload.isOwner,
          isAdministrator: payload.isAdministrator,
        }),
      )
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > reaction][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_REACTION_ERROR',
        ),
      )
    }
  }

  /**
   * The actor's reactions as the row-field swap reads them. The same type
   * again takes the reaction back (`Reaction.isTakenBackBy`): the second click
   * on "Like (1)" used to create another one and the count never went back to
   * zero.
   */
  private ledger(payload: Payload): UserEntryLedger {
    return {
      previous: async (ids): Promise<UserEntryPrevious | null> => {
        const previous = await this.reactions.findActiveByUserAmong(
          ids,
          payload.actor.id,
        )
        if (!previous) return null
        return {
          id: previous.id,
          takesBack: previous.isTakenBackBy(payload.type),
        }
      },
      add: async (): Promise<string> => {
        const reaction = Reaction.create({
          id: this.reactions.nextId(),
          user: payload.actor.id,
          type: payload.type,
        })
        await this.reactions.create(reaction)
        return reaction.id
      },
      remove: (id) => this.reactions.delete(id),
    }
  }
}
