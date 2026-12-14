import {
  blankToNull,
  enumOf,
  strongPassword,
  validationFieldErrors,
  validationOptions,
  withDefault,
  z,
  BULK_IDS_MAX,
  ValidatorRules,
} from '@lowcodejs/shared'
import type {
  Actor,
  FieldValidationSetting,
  MessageLocale,
} from '@lowcodejs/shared'

/**
 * The configured Zod comes out of here, from `@lowcodejs/shared` -- locale,
 * the messages of the house and the array item label --, the same in both apps
 * (_standards/architecture.md §9). **Import `z` from here, never from `zod`.**
 */
export { z }

/**
 * The `error` of the request language, for the controller to pass to
 * `schema.parse(data, validationOptions(locale))` (`backend-fastify.md` §12,
 * _doc-lib/zod.md#error-customization).
 */
export { validationOptions }

/** The first message of each field of a `ZodError`, keyed by the field path. */
export { validationFieldErrors }

/**
 * The rules the backend still uses outside the validators: the schemas themselves
 * live in `@lowcodejs/shared` (`shared/src/validators/`, `architecture.md` §9 and §10).
 */
export {
  BULK_IDS_MAX,
  ValidatorRules,
  blankToNull,
  enumOf,
  strongPassword,
  withDefault,
}

// ── Route request types (`backend-fastify.md` §2) ─────────────────────

/**
 * The request of a handler whose route validates one part by the Zod schema of
 * `shared/`: `request: FastifyRequest<ValidatedBody<typeof X>>`. The kernel validates
 * before the handler (`RouteSchema`), so the part arrives parsed. It is also where
 * the OpenAPI generator reads which validator the route uses: one declaration.
 */
export type ValidatedBody<Schema extends z.ZodType> = {
  Body: z.output<Schema>
}

/** `ValidatedBody` for the query string. */
export type ValidatedQuery<Schema extends z.ZodType> = {
  Querystring: z.output<Schema>
}

/** `ValidatedBody` for the path params. */
export type ValidatedParams<Schema extends z.ZodType> = {
  Params: z.output<Schema>
}

/** The Fastify request key of each validator part. */
type RequestKeyOf = {
  params: 'Params'
  query: 'Querystring'
  body: 'Body'
}

/**
 * A validator whose keys are the parts it validates together
 * (`z.object({ params, body })`): `FastifyRequest<ValidatedParts<typeof X, 'params' | 'body'>>`.
 */
export type ValidatedParts<
  Schema extends z.ZodObject,
  Part extends keyof RequestKeyOf & keyof z.output<Schema>,
> = { [Key in Part as RequestKeyOf[Key]]: z.output<Schema>[Key] }

/**
 * Who acts, in the use-case payload (`backend.md` §4.3): the `actor` the
 * authentication middleware validated against `ActorValidator` and the controller
 * passes on. It never comes from the request body.
 */
export type WithActor = { readonly actor: Actor }

/**
 * The response language (`backend-fastify.md` §12) on a route without a session: the
 * request's, which the `locale` hook resolved. With a session, it is `actor.locale`.
 */
export type WithLocale = { readonly locale: MessageLocale }

/**
 * Public route with an optional session: `null` for the visitor, and that is why the
 * language comes alongside, and not from `actor`.
 */
export type OptionalActor = {
  readonly actor: Actor | null
  readonly locale: MessageLocale
}

// ── Field configuration (fields and group of `field`) ─────────────────

/** Fields the use-case receives with a different shape than the validator returns. */
export type FieldPayloadOverrides = {
  readonly slug?: string
  readonly tableSlug?: string
  readonly allowCustomDropdownOptions?: boolean
  readonly fillWithCurrentUserWhenEmpty?: boolean
  readonly tip?: string | null
  readonly htmlContent?: string | null
  // Optional in the type (specs/clients may omit it); at runtime always [].
  readonly validations?: FieldValidationSetting[]
  // Optional in the type (specs/clients may omit it); at runtime always null.
  readonly visibleChipsLimit?: number | null
}

/** The keys `FieldPayloadOverrides` replaces in the inferred type. */
export type OverriddenKeys =
  | 'allowCustomDropdownOptions'
  | 'fillWithCurrentUserWhenEmpty'
  | 'tip'
  | 'htmlContent'
  | 'slug'
  | 'validations'
  | 'visibleChipsLimit'
