import type { JWTPayload } from '@lowcodejs/shared'
import type { Namespace, Socket } from 'socket.io'

/** Decodes and validates the access token. Provided by the kernel (fastify-jwt). */
export type JwtDecoder = (value: string) => JWTPayload | null

export type SocketAuthOptions = {
  /**
   * Requires MASTER privilege through the **group closure** (main + additional
   * + encompassed), not through the JWT `role`; consistent with RoleMiddleware.
   */
  readonly requireMaster?: boolean

  /** Requires MASTER or ADMINISTRATOR, also through the group closure. */
  readonly requirePrivileged?: boolean
}

/**
 * Socket.IO namespace authentication. Each namespace repeated the same
 * skeleton: read the handshake cookie, decode the token, check
 * it is of type ACCESS and hang the payload on `socket.data.user`.
 */
export abstract class SocketAuthContract {
  /** Installs the authentication middleware on the namespace. */
  abstract protect(
    namespace: Namespace,
    decode: JwtDecoder,
    options?: SocketAuthOptions,
  ): void

  /**
   * Remembers a namespace whose sockets `disconnectUser` must reach. `protect`
   * does it for the ones it guards; the chat root namespace, which authenticates
   * by its own handler, calls it directly.
   */
  abstract track(namespace: Namespace): void

  /**
   * Ends every open socket of the user, in every tracked namespace. The handshake
   * runs once per connection, so logging out or switching the account does not
   * close what is already open unless this is called
   * (`backend-fastify.md` §13 item 1; https://socket.io/docs/v4/middlewares/).
   */
  abstract disconnectUser(userId: string): void

  /**
   * Puts each authenticated socket in the user room on the plan
   * (`userPlaneRoom`); the pattern of the namespaces that deliver events per
   * recipient.
   */
  abstract joinUserRoom(namespace: Namespace): void

  /**
   * The token `sub` that `protect` hung on `socket.data.user`; `''`
   * on a socket without a session. Socket.IO types `socket.data` as `any`.
   */
  abstract userIdOf(socket: Socket): string

  /**
   * The plan the handshake asked for, **if** the user may enter it.
   *
   * Public because it is the missing guard and needs to be exercisable alone: the
   * `joinUserRoom` runs inside a `connection` callback, and testing through there
   * would require a `Namespace` double. Returns `''` (installation) when the request
   * does not hold up.
   *
   * `requested` is `unknown` because it comes from the handshake `auth`, which is arbitrary
   * JSON: the client chooses the type, not only the value. The implementation requires
   * a string in ObjectId shape before querying anything.
   */
  abstract resolvePlane(userId: string, requested: unknown): Promise<string>
}
