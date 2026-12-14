import { z } from '../../validator.js'

/**
 * An AI agent credential, as the listing returns it. There is no secret here on
 * purpose: it exists only once, in the creation response.
 */
export const WorkspaceAiAccessShowResponse = z.object({
  _id: z.string(),
  label: z.string(),
  /** Start of the secret, only to recognize which credential is which. */
  tokenPrefix: z.string(),
  expiresAt: z.string(),
  revokedAt: z.string().nullable(),
  lastUsedAt: z.string().nullable(),
  usageCount: z.number(),
})
export type WorkspaceAiAccessShowResponse = z.infer<
  typeof WorkspaceAiAccessShowResponse
>

/** What creation returns: the credential plus the connection pieces. */
export const WorkspaceAiAccessCreateResponse =
  WorkspaceAiAccessShowResponse.omit({
    revokedAt: true,
    lastUsedAt: true,
    usageCount: true,
  }).extend({
    /** In plain text, only once. */
    secret: z.string(),
    /** MCP endpoint of this installation. */
    mcpUrl: z.string(),
    /** Workspace slug, or `null` on the installation plane. */
    workspace: z.string().nullable(),
    /** Suggested name for the server in the MCP client. */
    name: z.string(),
  })
export type WorkspaceAiAccessCreateResponse = z.infer<
  typeof WorkspaceAiAccessCreateResponse
>
