import type {
  AdministratorUserCreateValidator,
  Merge,
  AdministratorUserBulkDeleteValidator,
  AdministratorUserBulkUpdateValidator,
  AdministratorUserLookupShowValidator,
} from '@lowcodejs/shared'

import type { WithActor, z } from '#core/validator'

// ── Create ────────────────────────────────────────────────────────────

/**
 * `actor` enters here for the same reason as in the update: assigning a privileged group
 * requires knowing **who** is assigning. Session scope, never from the body.
 */
export type AdministratorUserCreatePayload = Merge<
  z.infer<typeof AdministratorUserCreateValidator>,
  WithActor
>

// ── Trash and deletion ────────────────────────────────────────────────

export type AdministratorUserArchivePayload = Merge<
  z.infer<typeof AdministratorUserLookupShowValidator>,
  WithActor
>

export type AdministratorUserUnarchivePayload = Merge<
  z.infer<typeof AdministratorUserLookupShowValidator>,
  WithActor
>

export type AdministratorUserDeletePayload = Merge<
  z.infer<typeof AdministratorUserLookupShowValidator>,
  WithActor
>

// ── Bulk operations ────────────────────────────────────────────────

export type AdministratorUserBulkArchivePayload = Merge<
  z.infer<typeof AdministratorUserBulkDeleteValidator>,
  WithActor
>

export type AdministratorUserBulkUnarchivePayload = Merge<
  z.infer<typeof AdministratorUserBulkDeleteValidator>,
  WithActor
>

export type AdministratorUserBulkDeletePayload = Merge<
  z.infer<typeof AdministratorUserBulkDeleteValidator>,
  WithActor
>

export type AdministratorUserBulkUpdatePayload = Merge<
  z.infer<typeof AdministratorUserBulkUpdateValidator>,
  WithActor
>
