import type { AccountProfileUpdateValidator, Merge } from '@lowcodejs/shared'

import type { WithActor, z } from '#core/validator'

/**
 * Entry of the `profile` slice. The validator is the same as the screen's and lives in
 * `shared/src/validators/account/profile.validator.ts`; the use-case payload
 * stays here.
 */

/** The account itself is the session `actor`, never an id from the route. */
export type AccountProfileUpdatePayload = Merge<
  WithActor,
  z.infer<typeof AccountProfileUpdateValidator>
>
