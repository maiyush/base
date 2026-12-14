import { left, right, FIELD_TYPE } from '@lowcodejs/shared'
import type { Either, Field as Entity, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { Field } from '#domain/field/field.entity'
import { Table as TableEntity } from '#domain/table/table.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { fieldValidationInapplicableException } from '#features/_shared.field-validation-refusal'
import {
  tableLookupException,
  tableNotFoundException,
} from '#features/_shared.table-refusal'
import { groupLookup } from '#features/workspace/_shared.field-group'
import { groupFieldSlugException } from '#features/workspace/_shared.field-refusal'
import type { WorkspaceFieldGroupCreatePayload } from '#features/workspace/field-groups/field-groups.validator'
import { FieldRepository } from '#repositories/field/field.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import FieldValidationRuleRegistryService from '#services/field-validation-rule-registry/field-validation-rule-registry.service'
import I18nService from '#services/i18n/i18n.service'
import SlugService from '#services/slug/slug.service'

type Response = Either<HTTPException, Entity>
type Payload = Merge<WorkspaceFieldGroupCreatePayload, WithLocale>

@Service()
export default class WorkspaceFieldGroupCreateUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly rows: RowRepository,
    private readonly fields: FieldRepository,
    private readonly slugService: SlugService,
    private readonly ruleRegistry: FieldValidationRuleRegistryService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // A rule that does not apply to the type (IS_CPF on a DATE) was accepted and stayed
      // dead: the row write ignores it.
      const inapplicable = this.ruleRegistry.firstInapplicable(
        {
          type: payload.type,
          format: payload.format ?? null,
          multiple: payload.multiple,
        },
        payload.validations,
      )
      if (inapplicable)
        return left(fieldValidationInapplicableException(t, inapplicable))

      const tableSlug = payload.tableSlug ?? payload.slug
      if (!tableSlug) {
        return left(
          HTTPException.BadRequest(
            t('field.invalid_table'),
            'INVALID_TABLE_SLUG',
          ),
        )
      }

      // Defence in depth; the UI already blocks. The rule lives in the entity,
      // total over the enum.
      if (!Field.allowedInGroup(payload.type)) {
        return left(
          HTTPException.BadRequest(
            t('field.type_not_allowed_in_group'),
            'FIELD_TYPE_NOT_ALLOWED_IN_GROUP',
            { type: t('field.field_error_type_not_allowed_in_group') },
          ),
        )
      }

      const found = groupLookup(
        await this.tables.activeDetailBySlug(tableSlug),
        payload.groupSlug,
      )
      if (found.isLeft()) return left(tableLookupException(t, found.value))
      const { table, group: targetGroup } = found.value

      // Checks whether the parent FIELD_GROUP field is in the trash
      const parentField = table.fields.find(
        (f) =>
          f.type === FIELD_TYPE.FIELD_GROUP &&
          f.group?.slug === payload.groupSlug,
      )
      if (parentField?.trashed) {
        return left(
          HTTPException.Forbidden(
            t('field.group_is_trashed'),
            'GROUP_IS_TRASHED',
          ),
        )
      }

      let slugInput: string | undefined
      if (payload.tableSlug) slugInput = payload.slug
      const resolvedSlug = this.slugService.resolve({
        name: payload.name,
        slug: slugInput,
      })

      if (resolvedSlug.error) {
        return left(
          HTTPException.BadRequest(
            t('field.invalid_slug'),
            'INVALID_FIELD_SLUG',
            {
              slug: resolvedSlug.error,
            },
          ),
        )
      }

      const claimed = Field.claimSlug(resolvedSlug.slug, targetGroup.fields)
      if (claimed.isLeft())
        return left(groupFieldSlugException(t, claimed.value))
      const slug = claimed.value

      if (Field.hasDuplicateLabels(payload.dropdown)) {
        return left(
          HTTPException.Conflict(
            t('field.dropdown_options_duplicated'),
            'DROPDOWN_OPTION_ALREADY_EXISTS',
            { dropdown: t('field.dropdown_option_already_exists') },
          ),
        )
      }

      // `tableSlug` and `groupSlug` came from the route and are not fields: without
      // Mongoose's `strict` they would enter the document as they are.
      const { tableSlug: _tableSlug, groupSlug: _groupSlug, ...body } = payload
      const field = await this.fields.open({
        ...body,
        // Being born eligible is already being born visible in the parent listing (the form only exposes
        // `showInParentList`; the eye of Manage takes care of the rest later).
        visibleInParentList:
          payload.visibleInParentList ?? payload.showInParentList,
        defaultValue: Field.storedDefault(payload.type, payload.defaultValue),
        permissions: Field.openingPermissions(body.permissions),
        slug,
        group: null,
      })

      // POST-update doc, as in the root field: the builder cache
      // signature carries `updatedAt`, and with the previous one the old store (without the
      // group field) stayed valid until the next table read —
      // the first write to the item lost the field through `strict` (Mongo) or
      // found the column missing (Postgres).
      const rewritten = await this.tables.writeFieldLayout(
        table._id,
        TableEntity.groupFieldsRewrite(table, targetGroup.slug, (fields) => [
          ...fields,
          field,
        ]),
      )
      if (!rewritten) return left(tableNotFoundException(t))
      await this.rows.sync(rewritten)

      return right(field)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/field-groups > create][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FIELD_GROUP_CREATE_ERROR',
        ),
      )
    }
  }
}
