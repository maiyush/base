import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  GroupConfiguration,
  Table,
  Merge,
  WorkspaceFieldDeletePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { Table as TableEntity } from '#domain/table/table.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableNotFoundException } from '#features/_shared.table-refusal'
import {
  fieldNotFoundException,
  fieldPurgeException,
} from '#features/workspace/_shared.field-refusal'
import { FieldRepository } from '#repositories/field/field.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import DomainEventsService from '#services/domain-events/domain-events.service'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, null>
type Payload = Merge<WorkspaceFieldDeletePayload, WithLocale>

@Service()
export default class WorkspaceFieldDeleteUseCase {
  constructor(
    private readonly events: DomainEventsService,
    private readonly tables: TableRepository,
    private readonly fields: FieldRepository,
    private readonly rows: RowRepository,
    private readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Deletes a trashed field for good: its data, its place in the table (or in
   * its group) and its document.
   *
   * Compensation (decision #69, Mongo without a transaction): takes the field
   * out of the table, then deletes its document; a `left` or a throw after
   * the table let go gives the field back to the table (or to its group) as it
   * was read (`undo*`), so the route, which looks for it there, finds it again
   * and a second call finishes. Not root last: the route reads the document
   * too, and a document gone first answered 404 to the retry.
   */
  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const table = await this.tables.activeDetailBySlug(payload.slug)
      if (!table)
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )

      // If a group slug was provided, deletes the group field
      const groupSlug = payload.group
      if (groupSlug) {
        const targetGroup = table.groups?.find((g) => g.slug === groupSlug)
        if (!targetGroup) {
          return left(
            HTTPException.NotFound(
              t('common.group_not_found'),
              'GROUP_NOT_FOUND',
            ),
          )
        }
        return this.deleteFieldInGroup(t, payload, table, targetGroup)
      }

      // The field comes by a loose `_id`: without crossing it with the table,
      // `.../tables/<slug-A>/fields/<field-id-of-B>` deleted the field of the
      // other table of the same environment.
      const stored = await this.fields.findInScope(table, payload._id, {
        includeTrashed: true,
      })
      if (!stored) return left(fieldNotFoundException(t))

      const purgeable = stored.ensurePurgeable()
      if (purgeable.isLeft())
        return left(fieldPurgeException(t, purgeable.value))
      const field = stored.snapshot()

      // The data leaves before the field: with the store still knowing the column.
      // Without this the value reappeared when another field got the slug.
      await this.rows.clearField(table, field.slug)

      // The document that does not leave keeps the field on the table
      // (`undoDetach`). Without this it stayed outside `fields` and the route,
      // which looks for it there, answered 404 forever to whoever tried again.
      // The data already deleted above does not come back, and does not need
      // to: the field is in the trash and the new attempt deletes it again.
      const target = { id: field._id, slug: field.slug }
      let tableLetGo = false
      try {
        const detached = await this.transaction.run<HTTPException, null>(
          async () => {
            // Leaves `fields`, the `_schema` and the four orders.
            const detachedTable = await this.tables.detachField(
              table._id,
              target,
            )
            if (!detachedTable) return left(tableNotFoundException(t))
            tableLetGo = true
            await this.fields.delete(field._id)
            return right(null)
          },
        )
        if (detached.isLeft()) return left(detached.value)
      } catch (error) {
        if (tableLetGo) await this.undoDetach(table, target)
        return this.failed(t, error)
      }

      // The event goes out after the commit: a subscriber does not react to a field the
      // rollback gave back.
      await this.events.publish('field.removed', {
        tableSlug: table.slug,
        fieldId: field._id,
        fieldSlug: field.slug,
      })

      return right(null)
    } catch (error) {
      return this.failed(t, error)
    }
  }

  /** The action's `catch`: the known refusal as it came, the rest as 500. */
  private failed(t: Translate, error: unknown): Response {
    const known = ErrorTranslation.knownException(t, error)
    if (known) return left(known)
    logger.error({ err: error }, '[workspace/fields > delete][error]')
    return left(
      HTTPException.InternalServerError(
        t('common.server_error'),
        'WORKSPACE_FIELD_DELETE_ERROR',
      ),
    )
  }

  /**
   * Gives the field back to the table as it was read, after a document that
   * did not leave. Best effort: a failure here is logged, and the answer stays
   * the one of the original failure.
   */
  private async undoDetach(
    table: Table,
    field: { readonly id: string; readonly slug: string },
  ): Promise<void> {
    try {
      await this.tables.attachField(
        table._id,
        TableEntity.fieldReattachment(table, field),
      )
    } catch (error) {
      logger.error(
        { err: error },
        '[workspace/fields > delete][undo] incompleto',
      )
    }
  }

  /**
   * Gives the group back the fields it had, after a document that did not
   * leave. Best effort, like `undoDetach`.
   */
  private async undoGroupRewrite(
    table: Table,
    group: GroupConfiguration,
  ): Promise<void> {
    try {
      await this.tables.writeFieldLayout(
        table._id,
        TableEntity.groupFieldsRewrite(table, group.slug, () => group.fields),
      )
    } catch (error) {
      logger.error(
        { err: error },
        '[workspace/fields > delete][undo] incompleto',
      )
    }
  }

  private async deleteFieldInGroup(
    t: Translate,
    payload: Payload,
    parentTable: Table,
    targetGroup: GroupConfiguration,
  ): Promise<Response> {
    // The same guard as the direct branch, against the group this time: the field `_id`
    // must be among the fields of the group the route named.
    const found = await this.fields.findInScope(targetGroup, payload._id, {
      includeTrashed: true,
    })
    if (!found) return left(fieldNotFoundException(t))

    const purgeable = found.ensurePurgeable()
    if (purgeable.isLeft()) return left(fieldPurgeException(t, purgeable.value))
    const field = found.snapshot()

    // As in the direct branch: the document that does not leave keeps the
    // group with the fields it had (`undoGroupRewrite`).
    let groupLetGo = false
    try {
      const removed = await this.transaction.run<HTTPException, null>(
        async () => {
          const rewritten = await this.tables.writeFieldLayout(
            parentTable._id,
            TableEntity.groupFieldsRewrite(
              parentTable,
              targetGroup.slug,
              (fields) => fields.filter((f) => f._id !== field._id),
            ),
          )
          if (!rewritten) return left(tableNotFoundException(t))
          groupLetGo = true
          await this.fields.delete(field._id)
          return right(null)
        },
      )
      if (removed.isLeft()) return left(removed.value)
    } catch (error) {
      if (groupLetGo) await this.undoGroupRewrite(parentTable, targetGroup)
      return this.failed(t, error)
    }

    await this.events.publish('field.removed', {
      tableSlug: parentTable.slug,
      fieldId: field._id,
      fieldSlug: field.slug,
    })

    return right(null)
  }
}
