import { requiredText, slugIdParams, slugParams, z } from '../../validator.js'

/**
 * Maximum validity of an agent credential.
 *
 * One year, and not "forever": the secret stays stored in clear text in the
 * `~/.claude.json` of whoever connected, so the user's machine is part of the
 * surface. A ceiling forces the decision to be revisited; without it, the credential
 * of a laptop replaced in 2026 would still be valid in 2031.
 */
const MAX_DAYS = 365

/** The schema pieces of workspace/ai-accesses: Zod factories its validators share. */
export class WorkspaceAiAccessesSchemas {
  static readonly aiAccessCreateBody = () => {
    return {
      /** How the person recognizes this credential in the list. */
      label: requiredText(80),
      expiresInDays: z.number().int().min(1).max(MAX_DAYS).default(90),
    }
  }
}

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const WorkspaceAiAccessCreateValidator = z.object({
  params: z.object(slugParams()),
  body: z.object(WorkspaceAiAccessesSchemas.aiAccessCreateBody()),
})

export const WorkspaceAiAccessListValidator = z.object(slugParams())

export const WorkspaceAiAccessRevokeValidator = z.object(slugIdParams())
