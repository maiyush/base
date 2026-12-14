import { z, slugParams, requiredText } from '../../../validator.js'

/** The schema pieces of the register-ip extension: Zod factories its validators share. */
export class RegisterIpSchemas {
  static readonly registerIpParams = () => {
    return {
      ...slugParams(),
      rowId: requiredText(),
    }
  }
}

// ── One validator per route (`backend.md` §3) ─────────────────────────

export const RegisterIpRegisterValidator = z.object(
  RegisterIpSchemas.registerIpParams(),
)
