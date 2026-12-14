import { randomUUID } from 'node:crypto'

import { left, right, TABLE_PERMISSION } from '@lowcodejs/shared'
import type { Either, Dropdown, Field } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  fieldCustomOptionException,
  fieldNotFoundException,
  fieldOptionAddException,
} from '#features/workspace/_shared.field-refusal'
import type { WorkspaceFieldAddDropdownOptionPayload } from '#features/workspace/fields/fields.validator'
import { FieldRepository } from '#repositories/field/field.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'

type Response = Either<HTTPException, { option: Dropdown; field: Field }>

/** Whoever fills the record: creates or edits a row. */
const ROW_WRITERS = [
  TABLE_PERMISSION.CREATE_ROW,
  TABLE_PERMISSION.UPDATE_ROW,
] as const

/**
 * Adds an option to a DROPDOWN that accepts a custom option.
 *
 * The screen did this through the PUT of the whole field: it required UPDATE_FIELD -- whoever only
 * fills the record got 403, precisely the person the feature
 * exists for -- and rewrote the field configuration with the copy the screen had
 * in hand. Here the right is that of writing a row, the feature has to be turned on
 * in the field, and the write is a `$push` of a single option.
 *
 * Only a table field: a FIELD_GROUP subfield keeps creating options through the PUT of the
 * group field.
 */
@Service()
export default class WorkspaceFieldAddDropdownOptionUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly fields: FieldRepository,
    private readonly permission: PermissionService,
    private readonly i18n: I18nService,
  ) {}

  private async canWriteRows(
    tableId: string,
    actorUserId: string,
  ): Promise<boolean> {
    for (const requiredPermission of ROW_WRITERS) {
      const access = await this.permission.accessToTableId({
        tableId,
        requiredPermission,
        userId: actorUserId,
        httpMethod: 'POST',
      })
      if (access.isRight()) return true
    }
    return false
  }

  async execute(
    payload: WorkspaceFieldAddDropdownOptionPayload,
  ): Promise<Response> {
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

      const field = await this.fields.findInScope(table, payload._id)
      if (!field) return left(fieldNotFoundException(t))

      const accepted = field.acceptCustomOption()
      if (accepted.isLeft())
        return left(fieldCustomOptionException(t, accepted.value))

      if (!(await this.canWriteRows(table._id, payload.actor.id))) {
        return left(
          HTTPException.Forbidden(
            t('common.insufficient_permission'),
            'FORBIDDEN',
          ),
        )
      }

      const option: Dropdown = {
        id: payload.id ?? randomUUID(),
        label: payload.label,
        color: payload.color ?? null,
      }

      const added = field.addDropdownOption(option)
      if (added.isLeft()) return left(fieldOptionAddException(t, added.value))

      // The filter by the exact label closes the race of two people creating the
      // same option at the same time; the case-insensitive comparison stayed in the entity.
      const updated = await this.fields.addDropdownOption(field.id, option)
      if (!updated)
        return left(fieldOptionAddException(t, { code: 'OPTION_LABEL_TAKEN' }))

      return right({ option, field: updated })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[workspace/fields > add-dropdown-option][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FIELD_ADD_DROPDOWN_OPTION_ERROR',
        ),
      )
    }
  }
}
