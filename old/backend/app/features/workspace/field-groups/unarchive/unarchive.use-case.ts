import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import type { Field } from '#domain/field/field.entity'
import type HTTPException from '#exceptions/http.exception'
import { GroupFieldTrashUseCase } from '#features/workspace/_shared.field-group-trash.base'
import { fieldRestoreException } from '#features/workspace/_shared.field-refusal'
import { FieldRepository } from '#repositories/field/field.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { DateContract } from '#services/date/date.contract'
import DomainEventsService from '#services/domain-events/domain-events.service'
import I18nService from '#services/i18n/i18n.service'

@Service()
export default class WorkspaceFieldGroupUnarchiveUseCase extends GroupFieldTrashUseCase {
  // The constructor is explicit, and not inherited: `fastify-decorators` resolves the
  // dependencies through `design:paramtypes`, which is only emitted on the decorated class.
  constructor(
    fields: FieldRepository,
    tables: TableRepository,
    events: DomainEventsService,
    date: DateContract,
    i18n: I18nService,
  ) {
    super(fields, tables, events, date, i18n)
  }

  protected transition(
    t: Translate,
    field: Field,
  ): Either<HTTPException, Field> {
    const moved = field.restoreFromTrash()
    if (moved.isLeft()) return left(fieldRestoreException(t, moved.value))
    return right(moved.value)
  }

  protected readonly logTag = '[group > remove-from-trash][error]'
  protected readonly errorCode = 'REMOVE_GROUP_FIELD_FROM_TRASH_ERROR'
}
