import { CategoryTree } from '@lowcodejs/shared'
import { FIELD_TYPE, TableFields } from '@lowcodejs/shared'
import type {
  Field,
  Table,
  Merge,
  ConditionalFieldsUpdateConfigValidator,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithLocale, z } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type {
  ConditionalFieldRule,
  ConditionalFieldsConfig,
} from '#extensions/forms/plugins/conditional-fields/conditional-fields.types'
import { ConditionalFieldsConfigRepository } from '#extensions/forms/plugins/conditional-fields/repositories/conditional-fields-config/conditional-fields-config.repository'
import I18nService from '#services/i18n/i18n.service'

type Payload = Merge<
  {
    readonly table: Table
    readonly rules: z.infer<
      typeof ConditionalFieldsUpdateConfigValidator
    >['rules']
  },
  WithLocale
>

type Response = Either<HTTPException, ConditionalFieldsConfig>

@Service()
export default class ConditionalFieldsConfigUpdateUseCase {
  constructor(
    private readonly configs: ConditionalFieldsConfigRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const fieldMap = this.buildRuleFieldMap(payload.table)

      for (const rule of payload.rules) {
        const invalid = this.validateRule(t, rule, fieldMap)
        if (invalid) return left(invalid)
      }

      const conflict = this.findConflict(t, payload.rules)
      if (conflict) return left(conflict)

      const config = await this.configs.save({
        tableId: payload.table._id.toString(),
        tableSlug: payload.table.slug,
        rules: payload.rules,
      })

      return right(config)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[conditional-fields > update-config][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'CONDITIONAL_FIELDS_UPDATE_CONFIG_ERROR',
        ),
      )
    }
  }

  /** Fields eligible for a rule: the table's and the groups', without native nor trash. */
  private buildRuleFieldMap(table: Table): Map<string, Field> {
    const entries = TableFields.all(
      table,
      (field) => !field.trashed && !field.native,
    ).map((field) => [field._id.toString(), field] as const)

    return new Map(entries)
  }

  /** Values the controlling field can take in a condition. */
  private conditionOptions(field: Field): string[] {
    if (field.type === FIELD_TYPE.DROPDOWN) {
      return (field.dropdown ?? []).map((option) => option.id)
    }

    if (field.type === FIELD_TYPE.CATEGORY) {
      return CategoryTree.ids(field.category ?? [])
    }

    return []
  }

  /** `null` when the rule is valid. */
  private validateRule(
    t: Translate,
    rule: ConditionalFieldRule,
    fieldMap: Map<string, Field>,
  ): HTTPException | null {
    const sourceField = fieldMap.get(rule.sourceFieldId)

    if (!sourceField) {
      return HTTPException.BadRequest(
        t('ext_forms.conditional_field_source_not_found'),
        'CONDITIONAL_FIELD_SOURCE_NOT_FOUND',
        { sourceFieldId: t('ext_forms.conditional_field_source_not_found') },
      )
    }

    if (sourceField.slug !== rule.sourceFieldSlug) {
      return HTTPException.BadRequest(
        t('ext_forms.conditional_field_source_mismatch'),
        'CONDITIONAL_FIELD_SOURCE_MISMATCH',
        { sourceFieldSlug: t('ext_forms.field_error_source_slug_invalid') },
      )
    }

    if (!this.conditionOptions(sourceField).includes(rule.sourceValue)) {
      return HTTPException.BadRequest(
        t('ext_forms.conditional_field_source_value_not_found'),
        'CONDITIONAL_FIELD_SOURCE_VALUE_NOT_FOUND',
        { sourceValue: t('ext_forms.field_error_source_value_not_found') },
      )
    }

    const targetIds = [...rule.showFieldIds, ...rule.hideFieldIds]

    if (targetIds.includes(rule.sourceFieldId)) {
      return HTTPException.BadRequest(
        t('ext_forms.conditional_field_source_as_target'),
        'CONDITIONAL_FIELD_SOURCE_AS_TARGET',
        { sourceFieldId: t('ext_forms.field_error_source_as_target') },
      )
    }

    const invalidTarget = targetIds.find((fieldId) => !fieldMap.has(fieldId))

    if (invalidTarget) {
      return HTTPException.BadRequest(
        t('ext_forms.conditional_field_target_not_found'),
        'CONDITIONAL_FIELD_TARGET_NOT_FOUND',
        { targetFieldId: invalidTarget },
      )
    }

    return null
  }

  /** A rule cannot show and hide the same field. */
  private findConflict(
    t: Translate,
    rules: ConditionalFieldRule[],
  ): HTTPException | null {
    for (const rule of rules) {
      const conflict = rule.showFieldIds.find((fieldId) =>
        rule.hideFieldIds.includes(fieldId),
      )

      if (conflict) {
        return HTTPException.BadRequest(
          t('ext_forms.conditional_field_rule_conflict'),
          'CONDITIONAL_FIELD_RULE_CONFLICT',
          { targetFieldId: conflict },
        )
      }
    }

    return null
  }
}
