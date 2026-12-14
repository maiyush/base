import { slugParams, z } from '../../validator.js'

export type WorkspacePageShowPayload = z.infer<
  typeof WorkspacePageShowValidator
>

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const WorkspacePageShowValidator = z.object(slugParams())
