/**
 * What a template refuses, as domain facts: no HTTP status, no screen text
 * (`domain.md` §2).
 */
export type TemplateAdjustmentError =
  | { readonly code: 'TEMPLATE_ADJUSTMENT_NOT_ALLOWED'; readonly field: string }
  | { readonly code: 'TEMPLATE_ADJUSTMENT_INVALID'; readonly field: string }
