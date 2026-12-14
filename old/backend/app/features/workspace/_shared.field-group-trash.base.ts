import { left, right } from '@lowcodejs/shared'
import type { Either, Field as Entity } from '@lowcodejs/shared'

import type { Locale, Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { Field } from '#domain/field/field.entity'
import { Table as TableEntity } from '#domain/table/table.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  tableLookupException,
  tableNotFoundException,
} from '#features/_shared.table-refusal'
import {
  groupLookup,
  replaceGroupField,
} from '#features/workspace/_shared.field-group'
import { fieldNotFoundException } from '#features/workspace/_shared.field-refusal'
import type { FieldRepository } from '#repositories/field/field.repository'
import type { TableRepository } from '#repositories/table/table.repository'
import type { DateContract } from '#services/date/date.contract'
import type DomainEventsService from '#services/domain-events/domain-events.service'
import type I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, Entity>
/** `:slug`, `:groupSlug` and `:fieldId`, what the group trash actions validate. */
type Payload = {
  readonly slug: string
  readonly groupSlug: string
  readonly fieldId: string
  readonly locale: Locale
}

/**
 * Sending to the trash and taking out of it are the same procedure: find the table,
 * find the group, find the field, apply the entity's transition, store and
 * **rebuild both schemas** -- the group's and the parent table's, because the
 * changed field changes both.
 *
 * The subclasses declare the constructor and call `super`: `fastify-decorators`
 * resolves through `design:paramtypes`, and a subclass without its own constructor does not emit
 * that metadata.
 */
export abstract class GroupFieldTrashUseCase {
  constructor(
    protected readonly fields: FieldRepository,
    protected readonly tables: TableRepository,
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
      const found = groupLookup(
        await this.tables.activeDetailBySlug(payload.slug),
        payload.groupSlug,
      )
      if (found.isLeft()) return left(tableLookupException(t, found.value))
      const { table, group: targetGroup } = found.value

      // The `fieldId` comes from the path and the group comes from `:groupSlug`: without crossing the
      // two, access to one group sent a field of another table to the trash.
      const field = await this.fields.findInScope(
        targetGroup,
        payload.fieldId,
        { includeTrashed: true },
      )
      if (!field) return left(fieldNotFoundException(t))

      const moved = this.transition(t, field)
      if (moved.isLeft()) return left(moved.value)

      const updatedField = await this.fields.save(moved.value)
      // Removed between the read above and this write: same answer as when
      // the read itself misses it.
      if (!updatedField) return left(fieldNotFoundException(t))

      // The changed field changes both schemas: the group's and the parent table's.
      const rewritten = await this.tables.writeFieldLayout(
        table._id,
        TableEntity.groupFieldsRewrite(table, targetGroup.slug, (fields) =>
          replaceGroupField(fields, updatedField),
        ),
      )
      if (!rewritten) return left(tableNotFoundException(t))

      // Trashing is leaving the table for all purposes: the field vanishes from the reads
      // and the plugin config that references it becomes an orphan.
      if (updatedField.trashed) {
        await this.events.publish('field.removed', {
          tableSlug: table.slug,
          fieldId: updatedField._id,
          fieldSlug: updatedField.slug,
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
