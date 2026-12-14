import { type FIELD_VALIDATION } from '@lowcodejs/shared'
import type { FieldValidationSetting, ValueOf } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type {
  FieldValidationRuleBase,
  ValidationFieldShape,
} from '../field-validation/field-validation-rule.base'
import AreUniqueValuesRuleService from './internal/are-unique-values-rule/are-unique-values-rule.service'
import EmailExistsRuleService from './internal/email-exists-rule/email-exists-rule.service'
import GroupExistsRuleService from './internal/group-exists-rule/group-exists-rule.service'
import IsAlphaNumericRuleService from './internal/is-alpha-numeric-rule/is-alpha-numeric-rule.service'
import IsCnpjRuleService from './internal/is-cnpj-rule/is-cnpj-rule.service'
import IsCpfRuleService from './internal/is-cpf-rule/is-cpf-rule.service'
import IsEmailRuleService from './internal/is-email-rule/is-email-rule.service'
import IsIbanRuleService from './internal/is-iban-rule/is-iban-rule.service'
import IsInRangeRuleService from './internal/is-in-range-rule/is-in-range-rule.service'
import IsNotRuleService from './internal/is-not-rule/is-not-rule.service'
import IsNumericRuleService from './internal/is-numeric-rule/is-numeric-rule.service'
import IsPhoneRuleService from './internal/is-phone-rule/is-phone-rule.service'
import IsUniqueRuleService from './internal/is-unique-rule/is-unique-rule.service'
import IsUrlRuleService from './internal/is-url-rule/is-url-rule.service'
import NotEmptyRuleService from './internal/not-empty-rule/not-empty-rule.service'
import UserExistsRuleService from './internal/user-exists-rule/user-exists-rule.service'

export type ValidationRuleKey = ValueOf<typeof FIELD_VALIDATION>

/**
 * Catalog of configurable rules in `field.validations[]`. Each rule is a
 * service in `rules/<regra>-rule/`, injected into the registry.
 */
@Service()
export default class FieldValidationRuleRegistryService {
  private readonly rules: ReadonlyArray<FieldValidationRuleBase>
  private readonly byKey: ReadonlyMap<
    ValidationRuleKey,
    FieldValidationRuleBase
  >

  // New rule: create `rules/<regra>-rule/<regra>-rule.service.ts` and inject it
  // here. The frontend has the mirrored list (`FIELD_VALIDATION` +
  // `FIELD_VALIDATION_OPTIONS` in `lib/constant.ts`), and a pure rule repeats the
  // logic in `validatePureRules`. The order is that of `list()`.
  constructor(
    notEmpty: NotEmptyRuleService,
    isEmail: IsEmailRuleService,
    isNumeric: IsNumericRuleService,
    isAlphaNumeric: IsAlphaNumericRuleService,
    isInRange: IsInRangeRuleService,
    isIban: IsIbanRuleService,
    isNot: IsNotRuleService,
    isUrl: IsUrlRuleService,
    isPhone: IsPhoneRuleService,
    isCpf: IsCpfRuleService,
    isCnpj: IsCnpjRuleService,
    isUnique: IsUniqueRuleService,
    areUniqueValues: AreUniqueValuesRuleService,
    emailExists: EmailExistsRuleService,
    userExists: UserExistsRuleService,
    groupExists: GroupExistsRuleService,
  ) {
    this.rules = [
      notEmpty,
      isEmail,
      isNumeric,
      isAlphaNumeric,
      isInRange,
      isIban,
      isNot,
      isUrl,
      isPhone,
      isCpf,
      isCnpj,
      isUnique,
      areUniqueValues,
      emailExists,
      userExists,
      groupExists,
    ]
    this.byKey = new Map(this.rules.map((rule) => [rule.key, rule]))
  }

  /** The rule with this key, or `undefined` when there is none. */
  get(key: ValidationRuleKey): FieldValidationRuleBase | undefined {
    return this.byKey.get(key)
  }

  /** All registered rules. */
  list(): FieldValidationRuleBase[] {
    return [...this.rules]
  }

  /**
   * The first rule of `validations` that does not apply to the field (`appliesTo`)
   * or that does not exist, or `null`. On row write the inapplicable rule is
   * silently ignored; whoever creates the field gets the refusal.
   */
  firstInapplicable(
    field: ValidationFieldShape,
    validations: ReadonlyArray<FieldValidationSetting> | null | undefined,
  ): ValidationRuleKey | null {
    for (const configured of validations ?? []) {
      const rule = this.byKey.get(configured.rule)
      if (!rule || !rule.appliesTo(field)) return configured.rule
    }
    return null
  }
}
