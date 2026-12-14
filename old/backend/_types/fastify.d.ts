import 'fastify'

import type {
  Actor,
  AiAccessCredential,
  Table,
  Workspace,
  WorkspaceMember,
} from '@lowcodejs/shared'

import type { Locale } from '#core/i18n'
import type { LoggerObjectAudit } from '#services/logger-row-audit/logger-row-audit.service'

declare module 'fastify' {
  // Each property below is declared with `decorateRequest(<nome>, null)` in
  // `start/kernel.ts`, before the first hook: the request shape stays fixed
  // since creation and the initial value is `null`, never a reference object
  // shared between requests
  // (https://fastify.dev/docs/latest/Reference/Decorators/). That is why the type is
  // `X | null`, and not an optional property.
  export interface FastifyRequest {
    // Request language, from `Accept-Language` (`locale` hook); pt-BR at
    // the start, which is why it is the only one without `null` (`i18n.md` §3).
    locale: Locale
    // Who acts, from the token claims validated by `ActorSchema` in the
    // authentication middleware (`backend.md` §4.3). `null` without a session.
    actor: Actor | null
    // Workspace resolved by the global `onRequest` hook from the
    // `X-Workspace` header, and only from it; there is no fallback. `null` on the
    // instance routes (health-check, authentication, setup).
    workspace: Workspace | null
    // Tie of the authenticated user with `workspace`, resolved by the
    // authentication middleware. `null` when MASTER accesses a workspace of
    // which it is not a member; the bypass does not create a membership.
    membership: WorkspaceMember | null
    table: Table | null
    // Agent credential that authenticated the request, when it came through
    // `AiAccessMiddleware`. `null` on every cookie request. The MCP handler
    // reads from it the table the credential reaches — and only that.
    aiAccess: AiAccessCredential | null
    // Audit of the ROW targeted by a DELETE, read by the logger hook before the
    // handler: at `onResponse` the row no longer exists.
    auditTarget: LoggerObjectAudit | null
    // Id (or slug, for a table) of the object created by the POST, for the
    // CREATE log; the creation route does not have it in the params.
    auditCreatedId: string | null
    ownership: {
      isOwner: boolean
      isAdministrator: boolean
      // A guest with a profile that can only act on their own records
      // (contributor profile). The row use-case validates row.creator.
      ownOnly?: boolean
    } | null
  }

  // Route `config`: `public: true` comes from `PUBLIC_ROUTE` of
  // `#core/controllers` and is the only way for a route to skip the session.
  export interface FastifyContextConfig {
    public?: true
  }
}
