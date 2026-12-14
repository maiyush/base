import type {
  WorkspaceTableCreateValidator,
  Merge,
  WorkspaceTableSchemaImportValidator,
} from '@lowcodejs/shared'

import type { WithActor, z } from '#core/validator'

// ── Create and update ───────────────────────────────────────────────────

/** `actor` comes from the session, never from the body. */
export type WorkspaceTableCreatePayload = Merge<
  z.infer<typeof WorkspaceTableCreateValidator>,
  WithActor
>

/** The route body (the raw YAML) with whoever imports, coming from the session. */
export type WorkspaceTableSchemaImportPayload = Merge<
  z.infer<typeof WorkspaceTableSchemaImportValidator>,
  WithActor
>
