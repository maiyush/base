import { left, right } from '@lowcodejs/shared'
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
import { replaceGroupField } from '#features/workspace/_shared.field-group'
import {
  fieldDataException,
  fieldLockedEditException,
  fieldNativeEditException,
  fieldNotFoundException,
  groupFieldSlugException,
} from '#features/workspace/_shared.field-refusal'
import type { WorkspaceFieldGroupUpdatePayload } from '#features/workspace/field-groups/field-groups.validator'
import { FieldRepository } from '#repositories/field/field.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { DateContract } from '#services/date/date.contract'
import DomainEventsService from '#services/domain-events/domain-events.service'
import FieldDataCheckService from '#services/field-data-check/field-data-check.service'
import FieldValidationRuleRegistryService from '#services/field-validation-rule-registry/field-validation-rule-registry.service'
import I18nService from '#services/i18n/i18n.service'
import SlugService from '#services/slug/slug.service'

type Response = Either<HTTPException, Entity>
type Payload = Merge<WorkspaceFieldGroupUpdatePayload, WithLocale>

@Service()
export default class WorkspaceFieldGroupUpdateUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly fields: FieldRepository,
    private readonly rowStorage: RowRepository,
    private readonly dataCheck: FieldDataCheckService,
    private readonly slugService: SlugService,
    private readonly events: DomainEventsService,
    private readonly date: DateContract,
    private readonly ruleRegistry: FieldValidationRuleRegistryService,
    private readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const tableSlug = payload.tableSlug ?? payload.slug
      if (!tableSlug) {
        return left(
          HTTPException.BadRequest(
            t('field.invalid_table'),
            'INVALID_TABLE_SLUG',
          ),
        )
      }

      const found = groupLookup(
        await this.tables.activeDetailBySlug(tableSlug),
        payload.groupSlug,
      )
      if (found.isLeft()) return left(tableLookupException(t, found.value))
      const { table, group: targetGroup } = found.value

      // The `fieldId` comes from the path and the group comes from `:groupSlug`: without crossing the
      // two, access to one group reached a field of another table. The boundary
      // is the group itself, which is narrower than the table -- a group field
      // lives in `group.fields`, and not in `table.fields`.
      const current = await this.fields.findInScope(
        targetGroup,
        payload.fieldId,
      )
      if (!current) return left(fieldNotFoundException(t))
      const field = current.snapshot()

      // Turning on eligibility already reveals the column in the listing (only on the
      // off->on transition: the entity decides).
      const visibleInParentList = current.visibleInParentListAfter(payload)

      if (current.native) {
        const edited = current.editNative(payload, {
          showInParentList: payload.showInParentList,
          visibleInParentList,
        })
        if (edited.isLeft())
          return left(fieldNativeEditException(t, edited.value))

        // Field and group in the same transaction (decision #53): the group that does not
        // rewrite leaves the field as it was.
        return await this.transaction.run<HTTPException, Entity>(async () => {
          const updatedField = await this.fields.save(edited.value)
          if (!updatedField) return left(fieldNotFoundException(t))

          const rewritten = await this.tables.writeFieldLayout(
            table._id,
            TableEntity.groupFieldsRewrite(table, targetGroup.slug, (fields) =>
              replaceGroupField(fields, updatedField),
            ),
          )
          if (!rewritten) return left(tableNotFoundException(t))

          return right(updatedField)
        })
      }

      // The group context already comes from the URL: slug and group do not enter.
      const authorized = current.authorizeEdit(payload, {
        compareSlug: false,
        compareGroup: false,
      })
      if (authorized.isLeft())
        return left(fieldLockedEditException(t, authorized.value))

      // After the 403s above: who may not touch the field does not learn
      // which type the group refuses. A native field never changes type.
      // The same invariant as create, and now the same table: before, only
      // RELATIONSHIP left here, and an update could push FIELD_GROUP/REACTION/
      // EVALUATION into a group that create refused.
      if (!Field.allowedInGroup(payload.type)) {
        return left(
          HTTPException.BadRequest(
            t('field.type_not_allowed_in_group'),
            'FIELD_TYPE_NOT_ALLOWED_IN_GROUP',
            { type: t('field.field_error_type_not_allowed_in_group') },
          ),
        )
      }

      // The rule that does not apply to the type, as in create (F4b-11): accepted
      // here, it stayed dead, because the row write ignores it.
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

      // Do the items that already exist fit the new shape? The same guard as the root
      // field: uniqueness, numeric format and date checked **before**
      // storing — in Postgres the child table column would refuse the ALTER on the
      // next open() and the whole table stayed locked by the edit.
      const fits = await this.dataCheck.assertFits(
        table,
        field,
        {
          type: payload.type,
          format: payload.format ?? null,
          multiple: payload.multiple,
          validations: payload.validations ?? [],
        },
        { group: targetGroup.slug },
      )
      if (fits.isLeft()) return left(fieldDataException(t, fits.value))

      const nameChanged = payload.name !== field.name
      let slug = field.slug
      // The body slug wins, as in the base route; without it, the slug only changes
      // when the name changes.
      const slugChanged =
        Boolean(payload.slug?.trim()) && payload.slug !== field.slug
      if (nameChanged || slugChanged) {
        const resolvedSlug = this.slugService.resolve({
          name: payload.name,
          slug: payload.slug,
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
        slug = resolvedSlug.slug
      }

      const renamed = Field.renameSlug(slug, targetGroup.fields, field._id)
      if (renamed.isLeft())
        return left(groupFieldSlugException(t, renamed.value))

      if (Field.hasDuplicateLabels(payload.dropdown)) {
        return left(
          HTTPException.Conflict(
            t('field.dropdown_options_duplicated'),
            'DROPDOWN_OPTION_ALREADY_EXISTS',
            { dropdown: t('field.dropdown_option_already_exists') },
          ),
        )
      }

      // `tableSlug`, `groupSlug` and `fieldId` came from the route and are not fields:
      // without Mongoose's `strict` they would enter the `$set`.
      const {
        tableSlug: _tableSlug,
        groupSlug: _groupSlug,
        fieldId: _fieldId,
        ...body
      } = payload
      current.edit(
        {
          config: {
            ...body,
            visibleInParentList,
            category: current.boundCategory(payload.category),
          },
          type: payload.type,
          slug,
          defaultValue: payload.defaultValue,
          group: payload.group,
          trashed: payload.trashed,
        },
        this.date.now(),
      )

      // Field, data and group in the same transaction (decision #53): whatever fails
      // halfway leaves the field and the data as they were.
      return await this.transaction.run<HTTPException, Entity>(async () => {
        const updatedField = await this.fields.save(current)
        if (!updatedField) return left(fieldNotFoundException(t))

        // The stored data follows the new slug — with the table **as it was**, so the
        // driver finds the old key/column in the group item. Before, the rename
        // only changed the schema: the value stayed under the old key (invisible in
        // Mongo, an empty new column in Postgres).
        if (slug !== field.slug)
          await this.rowStorage.renameField(
            table,
            field.slug,
            slug,
            targetGroup.slug,
          )

        // POST-update doc, as in the root field: the builder cache
        // signature carries `updatedAt`, and with the previous one the old store (without the
        // group field) stayed valid until the next table read —
        // the first write to the item lost the field through `strict` (Mongo) or
        // found the column missing (Postgres).
        const rewritten = await this.tables.writeFieldLayout(
          table._id,
          TableEntity.groupFieldsRewrite(table, targetGroup.slug, (fields) =>
            replaceGroupField(fields, updatedField),
          ),
        )
        if (!rewritten) return left(tableNotFoundException(t))
        await this.rowStorage.sync(rewritten)

        if (payload.trashed) {
          await this.events.publish('field.removed', {
            tableSlug: table.slug,
            fieldId: field._id,
            fieldSlug: field.slug,
          })
        }

        return right(updatedField)
      })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/field-groups > update][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_FIELD_GROUP_UPDATE_ERROR',
        ),
      )
    }
  }
}
