import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Field,
  RowPayload,
  RowPayloadValue,
  UserMetadataField,
  UserMetadataGroup,
  UserMetadataValues,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Locale } from '#core/i18n'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import { DateContract } from '#services/date/date.contract'
import FieldFailureService from '#services/field-failure/field-failure.service'
import type { ValidationDeps } from '#services/field-validation/field-validation-rule.base'
import FieldValidationRuleRegistryService from '#services/field-validation-rule-registry/field-validation-rule-registry.service'
import RowService from '#services/row/row.service'

/** Where the values come from: a new account, or an edit that keeps the rest. */
export type UserMetadataMode = 'create' | 'update'

export type UserMetadataValidateInput = {
  /** The definition: the live groups, as `UserMetadataGroupRepository` lists them. */
  readonly groups: ReadonlyArray<UserMetadataGroup>
  /** The `metadata` of the body, by group slug and field slug. */
  readonly payload: Readonly<Record<string, Record<string, RowPayloadValue>>>
  /** What the account stores now; empty for a new one. */
  readonly current: UserMetadataValues
  readonly mode: UserMetadataMode
  /** The language of the messages: that of the writing account (`i18n.md` §3). */
  readonly locale: Locale
  /**
   * The owner editing their own profile: only the fields marked `selfEdit` are
   * taken; the rest comes from `current`.
   */
  readonly selfEdit?: boolean
}

/** Message by path (`metadata.<group>.<field>`), the way the 422 lists it. */
export type UserMetadataErrors = Record<string, string>

/**
 * A metadata field as the row validator reads it. The key is an alias, not the
 * slug: the row validator refuses the keys the platform fills (`status`,
 * `creator`...), and a field a user named "Status" must not collide with them.
 */
type AliasedField = {
  readonly alias: string
  readonly field: UserMetadataField
}

/**
 * The values of the metadata groups of an account (decision #44). It checks the
 * type, the format and `required` of each field with the row payload validator
 * and then the configurable rules (`field.validations`), without a table: the
 * rules that count rows (`IS_UNIQUE`) are refused by the group itself.
 */
@Service()
export default class UserMetadataValidatorService {
  constructor(
    private readonly rows: RowService,
    private readonly ruleRegistry: FieldValidationRuleRegistryService,
    private readonly failures: FieldFailureService,
    private readonly users: UserRepository,
    private readonly metadataGroups: UserMetadataGroupRepository,
    private readonly userGroups: UserGroupRepository,
    private readonly date: DateContract,
  ) {}

  /**
   * The values to store: `current` with what the payload changes, unknown keys
   * left out of the payload and values of removed groups and fields kept. Or the
   * messages of what failed.
   */
  async validate(
    input: UserMetadataValidateInput,
  ): Promise<Either<UserMetadataErrors, UserMetadataValues>> {
    const errors: UserMetadataErrors = {}
    const result: UserMetadataValues = structuredClone(input.current)
    const deps = this.deps()

    for (const group of this.liveGroups(input.groups)) {
      // An edit that does not mention the group leaves it as it is, and its
      // required fields are not asked for.
      if (input.mode === 'update' && !Object.hasOwn(input.payload, group.slug))
        continue

      const aliased = this.writableFields(group, input.selfEdit)
      if (aliased.length === 0) continue

      const incoming = input.payload[group.slug] ?? {}
      const row: RowPayload = {}
      for (const { alias, field } of aliased) {
        if (!Object.hasOwn(incoming, field.slug)) continue
        const value = incoming[field.slug]
        if (value !== undefined) row[alias] = value
      }

      const skipMissing = input.mode === 'update'
      const structural = await this.rows.validatePayload(
        row,
        aliased.map((item) => this.toRowField(item)),
        [],
        { skipMissing, locale: input.locale },
      )
      for (const { alias, field } of aliased) {
        const message = structural?.[alias]
        if (message) errors[this.path(group, field)] = message
      }

      for (const item of aliased) {
        const { alias, field } = item
        if (errors[this.path(group, field)]) continue
        if (skipMissing && !Object.hasOwn(row, alias)) continue

        const message = await this.firstRuleFailure(
          item,
          row,
          deps,
          input.locale,
        )
        if (message) errors[this.path(group, field)] = message
      }

      const values = { ...result[group.slug] }
      for (const { alias, field } of aliased) {
        if (Object.hasOwn(row, alias)) values[field.slug] = row[alias]
      }
      result[group.slug] = values
    }

    if (Object.keys(errors).length > 0) return left(errors)
    return right(result)
  }

  /**
   * The values that still have a definition: what a response shows. A group or
   * field removed leaves its values stored, but nobody reads them.
   */
  known(
    values: UserMetadataValues,
    groups: ReadonlyArray<UserMetadataGroup>,
  ): UserMetadataValues {
    const kept: UserMetadataValues = {}

    for (const group of this.liveGroups(groups)) {
      const stored = values[group.slug]
      if (!stored) continue

      const fields: Record<string, unknown> = {}
      for (const field of group.fields) {
        if (Object.hasOwn(stored, field.slug))
          fields[field.slug] = stored[field.slug]
      }
      kept[group.slug] = fields
    }

    return kept
  }

  /**
   * The accounts of a response with `metadata` reduced to what still has a
   * definition (`known`), reading the groups once.
   */
  async expose<T extends { readonly metadata: UserMetadataValues }>(
    accounts: ReadonlyArray<T>,
  ): Promise<T[]> {
    if (accounts.length === 0) return []

    const groups = await this.metadataGroups.listActiveView()
    return accounts.map((account) => ({
      ...account,
      metadata: this.known(account.metadata, groups),
    }))
  }

  /** A group turned off is not asked for, not written and not shown. */
  private liveGroups(
    groups: ReadonlyArray<UserMetadataGroup>,
  ): UserMetadataGroup[] {
    return groups.filter((group) => group.active && !group.trashed)
  }

  private writableFields(
    group: UserMetadataGroup,
    selfEdit: boolean | undefined,
  ): AliasedField[] {
    const fields = group.fields.filter((field) => {
      if (selfEdit) return field.permissions.selfEdit
      return true
    })
    return fields.map((field, index) => ({ alias: `f${index}`, field }))
  }

  private path(group: UserMetadataGroup, field: UserMetadataField): string {
    return `metadata.${group.slug}.${field.slug}`
  }

  /** The first configured rule that fails; one message per field. */
  private async firstRuleFailure(
    item: AliasedField,
    row: RowPayload,
    deps: ValidationDeps,
    locale: Locale,
  ): Promise<string | null> {
    const field = this.toRowField(item)

    for (const configured of item.field.validations) {
      const rule = this.ruleRegistry.get(configured.rule)
      if (!rule || !rule.appliesTo(field)) continue

      const failure = await rule.validate(row[item.alias], configured.config, {
        field,
        payload: row,
        currentRowId: null,
        deps,
      })
      if (failure) return this.failures.text(locale, failure)
    }

    return null
  }

  /**
   * The lookups the rules need. `countFieldValue` has no table to count in:
   * the group refuses the rules that call it, so it is never reached.
   */
  private deps(): ValidationDeps {
    return {
      countFieldValue: (): Promise<number> => Promise.resolve(0),
      userExistsByEmail: (email): Promise<boolean> =>
        this.users.activeEmailTaken(email),
      userExistsByIdOrEmail: (idOrEmail): Promise<boolean> =>
        this.users.existsActiveByIdOrEmail(idOrEmail),
      groupExistsById: (id): Promise<boolean> =>
        this.userGroups.existsActive(id),
    }
  }

  private toRowField(item: AliasedField): Field {
    const { alias, field } = item
    return {
      _id: alias,
      createdAt: this.date.now(),
      updatedAt: null,
      trashedAt: null,
      trashed: false,
      name: field.name,
      slug: alias,
      type: field.type,
      required: field.required,
      multiple: field.multiple,
      format: field.format,
      validations: field.validations,
      showInFilter: false,
      widthInForm: field.widthInForm,
      widthInList: null,
      widthInDetail: null,
      defaultValue: null,
      relationship: null,
      dropdown: field.dropdown,
      category: field.category,
      group: null,
    }
  }
}
