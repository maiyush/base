import { type FIELD_VALIDATION } from '@lowcodejs/shared'
import type {
  Field,
  ValueOf,
  FieldValidationConfig,
  QueryValue,
  RowPayload,
  RowPayloadValue,
} from '@lowcodejs/shared'

import type { FieldFailure } from '#services/field-failure/field-failure.service'

// Minimal field a rule inspects to decide eligibility. Used both
// in the back (ignore an inapplicable rule) and mirrored in the front (filter options).
export type ValidationFieldShape = Pick<Field, 'type' | 'format' | 'multiple'>

// Database dependencies the async rules consume. FieldValidationService
// builds them per call, with the current table captured in the closure; this way the core
// stays database agnostic.
export type ValidationDeps = {
  // Counts rows of the current table where `fieldSlug === value`, ignoring
  // `excludeRowId` (the row itself on update). Used by IS_UNIQUE.
  countFieldValue(
    fieldSlug: string,
    value: QueryValue,
    excludeRowId: string | null,
  ): Promise<number>
  // True if a user with this e-mail exists. Used by EMAIL_EXISTS.
  userExistsByEmail(email: string): Promise<boolean>
  // True if a user with this _id or e-mail exists. Used by USER_EXISTS.
  userExistsByIdOrEmail(idOrEmail: string): Promise<boolean>
  // True if a user group with this _id exists. Used by GROUP_EXISTS.
  groupExistsById(id: string): Promise<boolean>
}

export type ValidationContext = {
  readonly field: Field
  readonly payload: RowPayload
  // _id of the row being edited (update); null on creation.
  readonly currentRowId: string | null
  readonly deps: ValidationDeps
}

// Base of a field validation rule. Every rule is a service in
// `field-validation/rules/<regra>-rule/<regra>-rule.service.ts`, injected into the
// registry. `validate` returns an error message (PT-BR) or null when the value
// passes. A single async signature: pure rules simply await nothing.
//
// Only `NOT_EMPTY` looks at an empty value; the others ignore it (`isEmpty`) so as not to
// duplicate the requiredness.
export abstract class FieldValidationRuleBase {
  abstract readonly key: ValueOf<typeof FIELD_VALIDATION>
  abstract readonly label: string
  abstract readonly requiresConfig: boolean

  abstract appliesTo(field: ValidationFieldShape): boolean

  abstract validate(
    // `undefined` is the slug absent from the payload: the `RowPayload` index does not
    // declare it, but at runtime it is what arrives when the field was not sent.
    value: RowPayloadValue | undefined,
    config: FieldValidationConfig,
    context: ValidationContext,
  ): Promise<FieldFailure | null>

  /**
   * An "empty" value. Pure rules (except NOT_EMPTY) ignore it, so as not to
   * duplicate the requiredness check, which belongs to `required`/NOT_EMPTY.
   */
  protected isEmpty(value: RowPayloadValue | undefined): boolean {
    return value === null || value === undefined || value === ''
  }

  /**
   * The non-empty identifiers of a value that is a list or a single value. The
   * existence rules (USER_EXISTS, GROUP_EXISTS) check them one by one.
   */
  protected idCandidates(value: RowPayloadValue | undefined): string[] {
    if (Array.isArray(value)) {
      return value.filter(
        (item): item is string => typeof item === 'string' && item.length > 0,
      )
    }
    if (typeof value === 'string' && value) return [value]
    return []
  }
}
