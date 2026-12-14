import type { Namespace, Server as SocketIOServer } from 'socket.io'

import type { JwtDecoder } from '#services/socket-auth/socket-auth.contract'

/**
 * Base of the Socket.IO namespace services. Each one repeated the same
 * `private current` + `init()` that keeps the namespace + `namespace()` getter
 * byte for byte; what changes is the namespace name, the auth shielding and
 * the connection handlers, all inside `create()`.
 *
 * It is not a contract+impl pair: the contract of each namespace lives in its own
 * domain (`NotificationSocketContract`, etc.).
 */
export abstract class SocketNamespaceBase {
  private current: Namespace | null = null

  /** Opens the namespace, protects it and registers its own handlers. */
  protected abstract create(io: SocketIOServer, decode: JwtDecoder): Namespace

  init(io: SocketIOServer, decode: JwtDecoder): Namespace {
    this.current = this.create(io, decode)
    return this.current
  }

  namespace(): Namespace | null {
    return this.current
  }
}
