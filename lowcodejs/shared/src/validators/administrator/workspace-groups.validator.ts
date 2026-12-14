import { identifier, z } from '../../validator.js'

/** Entry of the `groups` resource (groups of an environment). */

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const AdministratorWorkspaceGroupListValidator = z.object(identifier())
