import { identifier, z } from '../../validator.js'

/** Entry of the `storage` slice. Single source of the routes' JSON Schema. */

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const AdministratorStorageDeleteValidator = z.object(identifier())
