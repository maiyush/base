// Value validation rules applicable to a field. Each key has a
// subfolder in `services/field/field-validation/rules/<rule>-rule`. Pure rules validate in the front and the
// back; those marked async (IS_UNIQUE, ARE_UNIQUE_VALUES, EMAIL_EXISTS,
// USER_EXISTS, GROUP_EXISTS) query the database and validate only in the back
// (authoritative).
export const FIELD_VALIDATION = {
  // Pure (synchronous)
  NOT_EMPTY: 'NOT_EMPTY',
  IS_EMAIL: 'IS_EMAIL',
  IS_NUMERIC: 'IS_NUMERIC',
  IS_ALPHA_NUMERIC: 'IS_ALPHA_NUMERIC',
  IS_IN_RANGE: 'IS_IN_RANGE',
  IS_IBAN: 'IS_IBAN',
  IS_NOT: 'IS_NOT',
  // Migrated from format (pure)
  IS_URL: 'IS_URL',
  IS_PHONE: 'IS_PHONE',
  IS_CPF: 'IS_CPF',
  IS_CNPJ: 'IS_CNPJ',
  // Async (they query the database)
  IS_UNIQUE: 'IS_UNIQUE',
  ARE_UNIQUE_VALUES: 'ARE_UNIQUE_VALUES',
  EMAIL_EXISTS: 'EMAIL_EXISTS',
  USER_EXISTS: 'USER_EXISTS',
  GROUP_EXISTS: 'GROUP_EXISTS',
} as const

export type FieldValidation =
  (typeof FIELD_VALIDATION)[keyof typeof FIELD_VALIDATION]

export const FIELD_VALIDATIONS: ReadonlyArray<FieldValidation> =
  Object.values(FIELD_VALIDATION)
