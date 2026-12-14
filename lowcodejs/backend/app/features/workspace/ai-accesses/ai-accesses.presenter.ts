import type {
  AiAccess,
  AiAccessRevoked,
} from '#domain/ai-access/ai-access.entity'

/**
 * What the screen needs to build the connection command, plus the secret,
 * which shows **once**, here, and never again.
 *
 * The command itself is built on the client, not here, for a concrete reason:
 * `app/hooks/secret-leak/secret-leak.service.ts` refuses `Bearer <token>` in any API
 * answer, and the command carries exactly that form. Returning the separate
 * pieces keeps the detector doing its job instead of demanding an exception
 * for the only route that legitimately returns a secret.
 */
export type AiAccessCreatedView = {
  _id: string
  label: string
  tokenPrefix: string
  expiresAt: Date
  secret: string
  /** MCP endpoint of this installation. */
  mcpUrl: string
  /** Workspace slug, or `null` on the installation plane. */
  workspace: string | null
  /** Suggested name for the server in the MCP client. */
  name: string
}

/** How the client connects, besides the credential itself. */
export type AiAccessConnection = {
  readonly secret: string
  readonly mcpUrl: string
  readonly workspace: string | null
  readonly name: string
}

export type AiAccessRevokedView = { _id: string; revokedAt: Date }

/** Credential entity and facts → the response shapes of the credential actions. */
export class AiAccessPresenter {
  static created(
    access: AiAccess,
    connection: AiAccessConnection,
  ): AiAccessCreatedView {
    const state = access.snapshot()
    return {
      _id: state.id,
      label: state.label,
      tokenPrefix: state.tokenPrefix,
      expiresAt: state.expiresAt,
      secret: connection.secret,
      mcpUrl: connection.mcpUrl,
      workspace: connection.workspace,
      name: connection.name,
    }
  }

  static revoked(revocation: AiAccessRevoked): AiAccessRevokedView {
    return { _id: revocation.id, revokedAt: revocation.revokedAt }
  }
}
