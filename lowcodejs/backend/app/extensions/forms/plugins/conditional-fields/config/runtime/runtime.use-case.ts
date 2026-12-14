import { TableFields, TableOwnership } from '@lowcodejs/shared'
import type { Table, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import type { OptionalActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { ConditionalFieldsConfig } from '#extensions/forms/plugins/conditional-fields/conditional-fields.types'
import { ConditionalFieldsConfigRepository } from '#extensions/forms/plugins/conditional-fields/repositories/conditional-fields-config/conditional-fields-config.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import I18nService from '#services/i18n/i18n.service'

type Payload = Merge<{ readonly table: Table }, OptionalActor>

type Response = Either<HTTPException, ConditionalFieldsConfig>

@Service()
export default class ConditionalFieldsConfigRuntimeUseCase {
  constructor(
    private readonly configs: ConditionalFieldsConfigRepository,
    private readonly fieldVisibility: FieldVisibilityService,
    private readonly i18n: I18nService,
  ) {}

  /**
   * The config **projected** for the form.
   *
   * The runtime route has `AuthenticationMiddleware.hook({ optional: true })`: on a
   * table with a public `CREATE_ROW`, the reader is an anonymous visitor. And it
   * returned the whole config -- ids and slugs of **all** the fields cited in the
   * rules, including those the rule itself exists to hide, and those the
   * field binding hides from that user.
   *
   * What the form needs is only the rule that talks about a field that
   * user can already see. A rule whose origin is hidden has no way to
   * fire; a hidden field among the targets is not rendered anyway. The config's `_id`
   * and the timestamps leave along, which the screen never read.
   */
  async execute({ locale, table, actor }: Payload): Promise<Response> {
    const t = this.i18n.translator(locale)
    try {
      const config = await this.configs.findByTable(
        table._id.toString(),
        table.slug,
      )

      // The fields a rule can cite: those of the first level **and** those
      // inside each group. `update-config` always accepted a group subfield
      // as origin and as target; looking only at `table.fields`, a subfield hidden
      // by the binding went into neither `hidden` nor `hiddenIds`, and the field the
      // rule exists to hide came back visible just for being in a group.
      const candidates = TableFields.all(table)

      const hidden = await this.fieldVisibility.hiddenSlugs({
        fields: candidates,
        // `form`: it is the context in which these rules run.
        context: 'form',
        userId: actor?.id,
        // `owner` arrives hydrated: `toString()` gave "[object Object]" and the owner
        // lost the owner view.
        isOwner: Boolean(actor) && TableOwnership.ownerId(table) === actor?.id,
      })

      const hiddenIds = new Set(
        candidates
          .filter((field) => hidden.has(field.slug))
          .map((field) => String(field._id)),
      )

      const rules = config.rules
        .filter((rule) => {
          if (hidden.has(rule.sourceFieldSlug)) return false
          return !hiddenIds.has(rule.sourceFieldId)
        })
        .map((rule) => ({
          ...rule,
          showFieldIds: rule.showFieldIds.filter((id) => !hiddenIds.has(id)),
          hideFieldIds: rule.hideFieldIds.filter((id) => !hiddenIds.has(id)),
        }))

      return right({
        tableId: config.tableId,
        tableSlug: config.tableSlug,
        rules,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[conditional-fields > runtime][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'CONDITIONAL_FIELDS_RUNTIME_ERROR',
        ),
      )
    }
  }
}
