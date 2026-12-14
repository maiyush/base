import type { RowPayload } from '@lowcodejs/shared'
import { FIELD_TYPE } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Locale } from '#core/i18n'
import { BASE_LOCALE } from '#core/i18n'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import FieldFailureService from '#services/field-failure/field-failure.service'
import RowService from '#services/row/row.service'
import type { RowTableContext } from '#services/row/row.service'

import type { ValidationDeps } from './field-validation-rule.base'
import FieldValidationRuleRegistryService from '../field-validation-rule-registry/field-validation-rule-registry.service'

export type FieldValidationOptions = {
  // Update parcial: ignora campos ausentes do payload.
  readonly skipMissing?: boolean
  // _id of the row being edited (update), for uniqueness rules to ignore the row itself.
  readonly currentRowId?: string | null
  /** The language of the `errors` sentences: that of the writing account (`i18n.md` §3). */
  readonly locale?: Locale
}

// Validation pass of the rules configured in `field.validations[]`. Runs
// after RowPayloadValidator (structural) on row create/update. Async
// because some rules (IS_UNIQUE, EMAIL_EXISTS, ...) query the database.

@Service()
export default class FieldValidationService {
  constructor(
    private readonly rowService: RowService,
    private readonly ruleRegistry: FieldValidationRuleRegistryService,
    private readonly users: UserRepository,
    private readonly userGroups: UserGroupRepository,
    private readonly failures: FieldFailureService,
  ) {}

  // Builds the database dependencies with the current table captured in the closure.
  private buildDeps(table: RowTableContext): ValidationDeps {
    return {
      countFieldValue: (fieldSlug, value, excludeRowId): Promise<number> =>
        this.rowService.countFieldValue(table, fieldSlug, value, excludeRowId),
      userExistsByEmail: (email): Promise<boolean> =>
        this.users.activeEmailTaken(email),
      userExistsByIdOrEmail: (idOrEmail): Promise<boolean> =>
        this.users.existsActiveByIdOrEmail(idOrEmail),
      groupExistsById: (id): Promise<boolean> =>
        this.userGroups.existsActive(id),
    }
  }

  async validate(
    payload: RowPayload,
    table: RowTableContext,
    options: FieldValidationOptions = {},
  ): Promise<Record<string, string> | null> {
    const currentRowId = options.currentRowId ?? null
    const deps = this.buildDeps(table)
    const errors: Record<string, string> = {}

    for (const field of table.fields ?? []) {
      if (field.native) continue
      // A field in the trash gets no value from anyone: enforcing its rule
      // blocked every row creation.
      if (field.trashed) continue
      if (field.type === FIELD_TYPE.HTML_CONTENT) continue
      if (!field.validations || field.validations.length === 0) continue
      if (options.skipMissing && !(field.slug in payload)) continue

      const value = payload[field.slug]

      for (const configured of field.validations) {
        const rule = this.ruleRegistry.get(configured.rule)
        // A rule that does not apply to the field (type changed, or stored before
        // create checked it) is ignored, as the base promises: `validate`
        // narrows the value trusting `appliesTo`.
        if (!rule || !rule.appliesTo(field)) continue

        const error = await rule.validate(value, configured.config ?? {}, {
          field,
          payload,
          currentRowId,
          deps,
        })

        // The first failing rule defines the field error (one msg per field).
        if (error) {
          errors[field.slug] = this.failures.text(
            options.locale ?? BASE_LOCALE,
            error,
          )
          break
        }
      }
    }

    if (Object.keys(errors).length > 0) return errors
    return null
  }
}
