import type { Server as SocketIOServer } from 'socket.io'

import type { JwtDecoder } from '#services/socket-auth/socket-auth.contract'

/** The process up: HTTP listening and Socket.IO created. */
export type ExtensionRuntimeContext = {
  readonly io: SocketIOServer
  readonly jwtDecode: JwtDecoder
}

export type ExtensionRuntimeStep = (
  context: ExtensionRuntimeContext,
) => void | Promise<void>

/** The counterpart of `onServerStart`: release what was opened (close queue worker). */
export type ExtensionRuntimeStopStep = () => void | Promise<void>

/**
 * What an extension can only do with the server **up**: open a socket
 * namespace, start a queue worker.
 *
 * They are two distinct moments, and mixing them was what brought the worker of
 * a tool into `bin/server.ts`, named by hand:
 *
 * - **boot** (`onReady`, every process that starts the kernel, e2e included):
 *   register guard, subscribe to event, publish provider — and register here what
 *   depends on the runtime.
 * - **start** (only the real server): the registered steps run, once,
 *   with the `io` already created.
 */
export abstract class ExtensionRuntimeContract {
  /** Called in the extension `boot.ts`. */
  abstract onServerStart(step: ExtensionRuntimeStep): void

  /** Called once by `bin/server.ts`. Returns how many steps ran. */
  abstract startAll(context: ExtensionRuntimeContext): Promise<number>

  /**
   * Called in `boot.ts`, along with `onServerStart`: what to undo when the
   * process is shut down. Without it the extension queue worker was left with the
   * job half done on SIGTERM.
   */
  abstract onServerStop(step: ExtensionRuntimeStopStep): void

  /** Called on shutdown by `bin/server.ts`. Never throws. */
  abstract stopAll(): Promise<void>
}
