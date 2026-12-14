import {
  ValidatorRules,
  email,
  requiredText,
  strongPassword,
  z,
} from '../../validator.js'

/**
 * The `authentication` input contract the form and the API share:
 * the same schema on both sides (_standards/architecture.md §10). Signing out and
 * switching accounts only the API validates: they
 * follow below, in this same file. The
 * sign-up and the password change have the password confirmation on screen, which the API
 * does not receive: the shape of those screens stays in the frontend.
 */

export const AuthenticationSessionSignInValidator = z.object({
  email: email(),
  // Here the password only needs to exist: the strength is checked against the hash.
  password: requiredText(),
})
export type AuthenticationSessionSignInPayload = z.infer<
  typeof AuthenticationSessionSignInValidator
>

export const AuthenticationSessionRequestCodeValidator = z.object({
  email: email(),
})
export type AuthenticationSessionRequestCodePayload = z.infer<
  typeof AuthenticationSessionRequestCodeValidator
>

export function signUpBody() {
  return {
    name: requiredText(),
    email: email(),
    password: strongPassword(),
  }
}

export const AuthenticationSessionSignUpValidator = z.object(signUpBody())

/** Single-use code of the magic link and the password recovery. */
export function validateCodeBody() {
  return {
    code: requiredText(),
    // Scopes the code to the requester: without this any live code in the system
    // authenticates any account.
    email: email(),
  }
}

export const AuthenticationSessionValidateCodeValidator =
  z.object(validateCodeBody())

export function resetPasswordBody() {
  return {
    password: strongPassword(),
  }
}

export const AuthenticationSessionResetPasswordValidator =
  z.object(resetPasswordBody())

/**
 * Entry of the `authentication` slice. Single source: the generator derives from here the
 * route's JSON Schema, reading the controller's `validate()`. Signing in, signing up,
 * asking for and validating the code and changing the password are the same schema in the form:
 * the schemas above.
 *
 * Email, password and code were rewritten operation by operation, with slightly
 * different messages between the copies. Today the message no longer lives in the
 * schema: it comes by `field.rule` from `shared/src/validator.ts`.
 */

/** The schema pieces of authentication/sessions: Zod factories its validators share. */
export class AuthenticationSessionsSchemas {
  // ── Sign in and sign out ─────────────────────────────────────────────────────
  static readonly signOutBody = () => {
    return {
      all: z.boolean().optional(),
    }
  }

  static readonly switchAccountBody = () => {
    return {
      accountId: requiredText(),
    }
  }
}

// ── Refresh ───────────────────────────────────────────────────────────

/** No schema: the payload comes from the token itself, already verified by the session. */
export type AuthenticationSessionRefreshTokenPayload = Readonly<{
  _id: string
  /** Generation stored in the refresh token. Absent in older tokens = 0. */
  sessionVersion?: number
}>

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const AuthenticationSessionSignOutValidator =
  ValidatorRules.optionalBody(
    z.object(AuthenticationSessionsSchemas.signOutBody()),
  )

export const AuthenticationSessionSwitchAccountValidator = z.object(
  AuthenticationSessionsSchemas.switchAccountBody(),
)

// ── What the client sends (`architecture.md` §10) ──────────────────────

export type AuthenticationSessionSignUpPayload = z.infer<
  typeof AuthenticationSessionSignUpValidator
>

export type AuthenticationSessionValidateCodePayload = z.infer<
  typeof AuthenticationSessionValidateCodeValidator
>

export type AuthenticationSessionResetPasswordPayload = z.infer<
  typeof AuthenticationSessionResetPasswordValidator
>
