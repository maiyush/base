import { FIELD_TYPE } from '@lowcodejs/shared'
import type {
  Actor,
  Table,
  CascadeDropdownSaveConfigValidator,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { z } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import CascadeDropdownQueryService from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown-query.service'
import { CASCADE_FIELD_TYPE } from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown.types'
import type {
  CascadeDropdownConfig,
  CascadeDropdownFilter,
} from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown.types'
import { CascadeDropdownConfigRepository } from '#extensions/forms/plugins/cascade-dropdown/repositories/cascade-dropdown-config/cascade-dropdown-config.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'

type Body = z.infer<typeof CascadeDropdownSaveConfigValidator>['body']

type Payload = {
  readonly targetTableSlug: string
  readonly targetFieldId: string
  readonly body: Body
  readonly actor: Actor
}

type FilterInput = Pick<
  CascadeDropdownFilter,
  | 'fieldId'
  | 'fieldSlug'
  | 'operator'
  | 'value'
  | 'values'
  | 'dateStart'
  | 'dateEnd'
>

type Response = Either<HTTPException, CascadeDropdownConfig>

@Service()
export default class CascadeDropdownConfigSaveUseCase {
  constructor(
    private readonly configs: CascadeDropdownConfigRepository,
    private readonly query: CascadeDropdownQueryService,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const targetTable = await this.tables.activeDetailBySlug(
        payload.targetTableSlug,
      )
      if (!targetTable) {
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )
      }

      const targetField = targetTable.fields.find(
        (field) => this.query.fieldId(field) === payload.targetFieldId,
      )
      if (!targetField || targetField.trashed) {
        return left(
          HTTPException.NotFound(
            t('common.field_not_found'),
            'FIELD_NOT_FOUND',
          ),
        )
      }

      if (targetField.type !== FIELD_TYPE.RELATIONSHIP) {
        return left(
          HTTPException.BadRequest(
            t('ext_forms.field_must_be_relationship'),
            'FIELD_MUST_BE_RELATIONSHIP',
          ),
        )
      }

      if (!targetField.relationship?.table?.slug) {
        return left(
          HTTPException.BadRequest(
            t('ext_forms.relationship_not_configured'),
            'RELATIONSHIP_NOT_CONFIGURED',
          ),
        )
      }

      if (
        targetField.relationship.table.slug !== payload.body.sourceTableSlug
      ) {
        return left(
          HTTPException.BadRequest(
            t('ext_forms.source_table_must_be_related'),
            'SOURCE_TABLE_MISMATCH',
          ),
        )
      }

      const sourceTable = await this.tables.activeDetailBySlug(
        payload.body.sourceTableSlug,
      )
      if (!sourceTable) {
        return left(
          HTTPException.NotFound(
            t('ext_forms.source_table_not_found'),
            'SOURCE_TABLE_NOT_FOUND',
          ),
        )
      }

      const parentField = this.query.findFieldByIdOrSlug(
        targetTable.fields,
        payload.body.parentFieldId,
        payload.body.parentFieldSlug,
      )
      const childField = this.query.findFieldByIdOrSlug(
        sourceTable.fields,
        payload.body.childFieldId,
        payload.body.childFieldSlug,
      )

      if (!parentField || parentField.trashed || parentField.native) {
        return left(
          HTTPException.BadRequest(
            t('ext_forms.invalid_parent_field'),
            'INVALID_PARENT_FIELD',
          ),
        )
      }

      if (!CASCADE_FIELD_TYPE[parentField.type].selectableParent) {
        return left(
          HTTPException.BadRequest(
            t('ext_forms.unsupported_parent_field_type'),
            'UNSUPPORTED_PARENT_FIELD_TYPE',
          ),
        )
      }

      if (!childField || childField.trashed || childField.native) {
        return left(
          HTTPException.BadRequest(
            t('ext_forms.invalid_child_field'),
            'INVALID_CHILD_FIELD',
          ),
        )
      }

      if (!CASCADE_FIELD_TYPE[childField.type].selectableParent) {
        return left(
          HTTPException.BadRequest(
            t('ext_forms.unsupported_child_field_type'),
            'UNSUPPORTED_CHILD_FIELD_TYPE',
          ),
        )
      }

      // The same rule the read applies: without both sides pointing to the
      // same table the config is saved and never cascades.
      if (!this.query.relationshipTablesMatch(parentField, childField)) {
        return left(
          HTTPException.BadRequest(
            t('ext_forms.cascade_relationship_mismatch'),
            'CASCADE_RELATIONSHIP_MISMATCH',
          ),
        )
      }

      const invalidFilter = this.findInvalidFilter(t, sourceTable, payload.body)
      if (invalidFilter) return left(invalidFilter)

      if (await this.filtersOnHiddenField(sourceTable, payload)) {
        return left(
          HTTPException.Forbidden(
            t('ext_forms.filter_field_hidden'),
            'FILTER_FIELD_HIDDEN',
          ),
        )
      }

      const config = await this.configs.save({
        targetTableSlug: payload.targetTableSlug,
        targetFieldId: payload.targetFieldId,
        targetFieldSlug: targetField.slug,
        // The id comes from the table resolved by the slug (which was already checked against the
        // relationship), and not from the body: the body stored the id of another table.
        sourceTableId: String(sourceTable._id),
        sourceTableSlug: sourceTable.slug,
        parentFieldId: this.query.fieldId(parentField),
        parentFieldSlug: parentField.slug,
        childFieldId: this.query.fieldId(childField),
        childFieldSlug: childField.slug,
        enabled: payload.body.enabled,
        parentWidth: payload.body.parentWidth,
        childWidth: payload.body.childWidth,
        filters: payload.body.filters,
      })

      return right(config)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[cascade-dropdown > save-config][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'CASCADE_DROPDOWN_SAVE_CONFIG_ERROR',
        ),
      )
    }
  }

  /**
   * Does some **new or changed** filter fall on a source field hidden from whoever
   * saves? The options apply the filter on read, and the presence of rows (or
   * `meta.total`) answered "the hidden field contains X", one character at a time,
   * to whoever rewrote the config with another value. A filter identical to the
   * one already stored stays accepted: rewriting someone else's config (width,
   * turning on and off) cannot break, and it does not leak what the actor chose.
   */
  private async filtersOnHiddenField(
    sourceTable: Table,
    payload: Payload,
  ): Promise<boolean> {
    if (payload.body.filters.length === 0) return false
    const hidden = await this.query.hiddenSlugsFor(
      sourceTable,
      payload.actor.id,
    )
    if (hidden.size === 0) return false

    const stored = await this.configs.findByTarget(
      payload.targetTableSlug,
      payload.targetFieldId,
    )
    const kept = new Set(
      (stored?.filters ?? []).map((filter) => this.filterKey(filter)),
    )

    return payload.body.filters.some((filter) => {
      const field = this.query.findFieldByIdOrSlug(
        sourceTable.fields,
        filter.fieldId,
        filter.fieldSlug,
      )
      if (!field || !hidden.has(field.slug)) return false
      return !kept.has(this.filterKey(filter))
    })
  }

  private filterKey(filter: FilterInput): string {
    return JSON.stringify([
      filter.fieldId,
      filter.fieldSlug,
      filter.operator,
      filter.value ?? null,
      filter.values ?? [],
      filter.dateStart ?? null,
      filter.dateEnd ?? null,
    ])
  }

  /** `null` when every filter points to an existing and filterable field. */
  private findInvalidFilter(
    t: Translate,
    sourceTable: Table,
    body: Body,
  ): HTTPException | null {
    for (const filter of body.filters) {
      const filterField = this.query.findFieldByIdOrSlug(
        sourceTable.fields,
        filter.fieldId,
        filter.fieldSlug,
      )

      if (!filterField || filterField.trashed || filterField.native) {
        return HTTPException.BadRequest(
          t('ext_forms.invalid_filter_field'),
          'INVALID_FILTER_FIELD',
        )
      }

      if (!CASCADE_FIELD_TYPE[filterField.type].filterable) {
        return HTTPException.BadRequest(
          t('ext_forms.unsupported_filter_field_type'),
          'UNSUPPORTED_FILTER_FIELD_TYPE',
        )
      }
    }

    return null
  }
}
