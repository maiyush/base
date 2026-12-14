import type {
  AuthenticationSessionResetPasswordValidator,
  Merge,
} from '@lowcodejs/shared'

import type { WithActor, z } from '#core/validator'

// ── Password recovery and magic link ─────────────────────────────────

export type AuthenticationSessionResetPasswordPayload = Merge<
  z.infer<typeof AuthenticationSessionResetPasswordValidator>,
  WithActor
>
