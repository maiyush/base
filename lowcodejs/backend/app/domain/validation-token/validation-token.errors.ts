/**
 * What a recovery code refuses, as domain facts: no HTTP status, no screen
 * text (`domain.md` §2).
 *
 * `VALIDATION_TOKEN_LAPSED` is the code that outlived its window on this very
 * call: the answer is the same as `EXPIRED`, but the use-case still has to
 * write the expiry down.
 */
export type ValidationTokenRedeemError =
  | { readonly code: 'VALIDATION_TOKEN_ALREADY_USED' }
  | { readonly code: 'VALIDATION_TOKEN_EXPIRED' }
  | { readonly code: 'VALIDATION_TOKEN_LAPSED' }

export type ValidationTokenError = ValidationTokenRedeemError
