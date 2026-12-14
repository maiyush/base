import {
  z,
  slugParams,
  requiredText,
  ValidatorRules,
  withDefault,
} from '../../../validator.js'

/** Ceiling of filters per config and of values per filter. */
export const CASCADE_MAX_FILTERS = 50
export const CASCADE_MAX_FILTER_VALUES = 200

/** The operators a filter compares with. */
export const CASCADE_FILTER_OPERATORS = [
  'equals',
  'not_equals',
  'contains',
  'is_empty',
  'is_not_empty',
  'date_between',
] as const

/** The schema pieces of the cascade-dropdown extension: Zod factories its validators share. */
export class CascadeDropdownSchemas {
  private static readonly filterOperator = () => {
    return z.enum(CASCADE_FILTER_OPERATORS)
  }

  /** Filter text that can be cleared: missing is the same as null. */
  private static readonly nullableText = () => {
    return withDefault(z.string().trim().max(2048), null)
  }

  private static readonly filter = () => {
    return z.object({
      id: requiredText(),
      fieldId: requiredText(),
      fieldSlug: requiredText(),
      fieldType: requiredText(),
      operator: CascadeDropdownSchemas.filterOperator(),
      value: CascadeDropdownSchemas.nullableText(),
      values: z
        .array(z.string().trim().max(2048))
        .max(CASCADE_MAX_FILTER_VALUES)
        .default([]),
      dateStart: CascadeDropdownSchemas.nullableText(),
      dateEnd: CascadeDropdownSchemas.nullableText(),
    })
  }

  static readonly cascadeDropdownParams = () => {
    return {
      ...slugParams(),
      fieldId: requiredText(),
    }
  }

  static readonly cascadeDropdownOptionsParams = () => {
    return {
      ...slugParams(),
      targetTableSlug: requiredText(),
      fieldId: requiredText(),
    }
  }

  static readonly cascadeDropdownChildOptionsQuery = () => {
    return {
      parentValue: requiredText(2048),
      search: ValidatorRules.search(),
      page: ValidatorRules.page(),
      perPage: ValidatorRules.perPage().default(20),
    }
  }

  static readonly cascadeDropdownParentOptionsQuery = () => {
    return {
      search: ValidatorRules.search(),
    }
  }

  /** Width of one of the pair's two columns, in percent. */
  private static readonly columnWidth = (fallback: number) => {
    return z.number().min(1).max(100).default(fallback)
  }

  static readonly cascadeDropdownConfigBody = () => {
    return {
      sourceTableId: requiredText(),
      sourceTableSlug: requiredText(),
      parentFieldId: requiredText(),
      parentFieldSlug: requiredText(),
      childFieldId: requiredText(),
      childFieldSlug: requiredText(),
      enabled: z.boolean().default(true),
      parentWidth: CascadeDropdownSchemas.columnWidth(30),
      childWidth: CascadeDropdownSchemas.columnWidth(70),
      filters: z
        .array(CascadeDropdownSchemas.filter())
        .max(CASCADE_MAX_FILTERS)
        .default([]),
    }
  }
}

// ── One validator per route (`backend.md` §3) ─────────────────────────

export const CascadeDropdownChildOptionsValidator = z.object({
  params: z.object(CascadeDropdownSchemas.cascadeDropdownOptionsParams()),
  query: z.object(CascadeDropdownSchemas.cascadeDropdownChildOptionsQuery()),
})

export const CascadeDropdownParentOptionsValidator = z.object({
  params: z.object(CascadeDropdownSchemas.cascadeDropdownOptionsParams()),
  query: z.object(CascadeDropdownSchemas.cascadeDropdownParentOptionsQuery()),
})

export const CascadeDropdownSaveConfigValidator = z.object({
  params: z.object(CascadeDropdownSchemas.cascadeDropdownParams()),
  body: z.object(CascadeDropdownSchemas.cascadeDropdownConfigBody()),
})

export const CascadeDropdownShowConfigValidator = z.object(
  CascadeDropdownSchemas.cascadeDropdownParams(),
)
