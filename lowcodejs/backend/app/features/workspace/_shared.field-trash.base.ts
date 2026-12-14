import { left, right } from '@lowcodejs/shared'
import type { Either, Field as Entity } from '@lowcodejs/shared'

import type { Locale, Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { Field } from '#domain/field/field.entity'
import { Table as TableEntity } from '#domain/table/table.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableNotFoundException } from '#features/_shared.table-refusal'
import { fieldNotFoundException } from '#features/workspace/_shared.field-refusal'
import type { FieldRepository } from '#repositories/field/field.repository'
import type { RowRepository } from '#repositories/row/row.repository'
import type { TableRepository } from '#repositories/table/table.repository'
import type { DateContract } from '#services/date/date.contract'
import type DomainEventsService from '#services/domain-events/domain-events.service'
import type I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, Entity>
/** `:slug` + the field's `:_id`, what send-to-trash and remove-from-trash validate. */
type Payload = {
  readonly slug: string
  readonly _id: string
  readonly locale: Locale
}

/**
 * Sending the table field to the trash and taking it out of it are the same
 * procedure: find the table, find the field **inside it**, apply the
 * entity's transition, store and rebuild `_schema`. It mirrors the
 * `GroupFieldTrashUseCase` of `field/group/`.
 *
 * The subclasses declare the constructor and call `super`: `fastify-decorators`
 * resolves through `design:paramtypes`, and a subclass without its own constructor does not emit
 * that metadata.
 */
export abstract class TableFieldTrashUseCase {
  constructor(
    protected readonly fields: FieldRepository,
    protected readonly tables: TableRepository,
    protected readonly rows: RowRepository,
    protected readonly events: DomainEventsService,
    protected readonly date: DateContract,
    protected readonly i18n: I18nService,
  ) {}

  /** The entity's transition, already translated (it is in the trash, it is native...). */
  protected abstract transition(
    t: Translate,
    field: Field,
  ): Either<HTTPException, Field>
  protected abstract readonly logTag: string
  protected abstract readonly errorCode: string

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

      // The field comes by a loose `_id`: without crossing it with the table,
      // `.../tables/<slug-A>/fields/<field-id-of-B>` reached the field of the
      // other table of the same environment.
      const field = await this.fields.findInScope(table, payload._id, {
        includeTrashed: true,
      })
      if (!field) return left(fieldNotFoundException(t))
      const before = field.snapshot()

      const moved = this.transition(t, field)
      if (moved.isLeft()) return left(moved.value)

      const updatedField = await this.fields.save(moved.value)
      // Removed between the read above and this write: same answer as when
      // the read itself misses it.
      if (!updatedField) return left(fieldNotFoundException(t))

      // With the table's groups: without them every FIELD_GROUP was persisted with an
      // empty schema in `_schema`, wrong for whoever reads `_schema` directly
      // (export, clone, validation).
      const fresh = await this.tables.detail(table._id)
      if (fresh) {
        const refreshed = await this.tables.writeFieldLayout(
          fresh._id,
          TableEntity.schemaRefresh(fresh),
        )
        if (!refreshed) return left(tableNotFoundException(t))
        await this.rows.sync(refreshed)
      }

      // Trashing is leaving the table for all purposes; restoring does not announce.
      if (updatedField.trashed) {
        await this.events.publish('field.removed', {
          tableSlug: table.slug,
          fieldId: before._id,
          fieldSlug: before.slug,
        })
      }

      return right(updatedField)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, this.logTag)
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          this.errorCode,
        ),
      )
    }
  }
}
