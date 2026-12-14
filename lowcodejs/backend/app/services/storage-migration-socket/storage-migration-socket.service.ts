import { Service } from 'fastify-decorators'
import type { Namespace, Server as SocketIOServer } from 'socket.io'

import { logger } from '#core/logger'
import type { JwtDecoder } from '#services/socket-auth/socket-auth.contract'
import { SocketAuthContract } from '#services/socket-auth/socket-auth.contract'
import { SocketNamespaceBase } from '#services/socket-namespace/socket-namespace.service'

import {
  STORAGE_MIGRATION_NAMESPACE,
  StorageMigrationSocketContract,
  StorageMigrationRoom,
} from './storage-migration-socket.contract'

@Service()
export default class StorageMigrationSocketService
  extends SocketNamespaceBase
  implements StorageMigrationSocketContract
{
  constructor(private readonly auth: SocketAuthContract) {
    super()
  }

  protected create(io: SocketIOServer, decode: JwtDecoder): Namespace {
    const namespace = io.of(STORAGE_MIGRATION_NAMESPACE)

    this.auth.protect(namespace, decode, { requireMaster: true })

    namespace.on('connection', (socket) => {
      const userId = this.auth.userIdOf(socket)

      /*
        Per-plan room, not a namespace broadcast.

        `protect(..., { requireMaster: true })` filters by **role**, not by
        environment: without the room, every worker `namespace.emit` delivered the
        `filename`, `_id` and error message of each file of environment A to the
        MASTER connected on environment B. The other namespaces of the repository already
        deliver by plan room; this was the only one that did not.

        The plan came from the handshake **raw**. The comment said `protect`
        had already checked it, and it had not: `protect` reads the cookie and the role, and
        never looks at `auth.workspace`. What checks it is `resolvePlane`, the same
        as the other namespaces — including the value shape, which in the handshake is
        arbitrary JSON.
      */
      const requested: unknown = socket.handshake.auth?.workspace
      void this.joinPlaneRoom(socket, userId, requested)

      logger.info(`[StorageMigration WS] Conectado: ${userId}`)

      socket.on('disconnect', () => {
        logger.info(`[StorageMigration WS] Desconectado: ${userId}`)
      })
    })

    return namespace
  }

  /**
   * Fire-and-forget of `connection`, which is synchronous. Same design as
   * `socket-auth` `joinResolvedPlane`: a denied plan (or failure) falls into the
   * installation, which delivers no environment event at all.
   *
   * Public for the same reason as `resolvePlane`: `connection` is a Socket.IO
   * callback, and exercising it through there would require a double of a whole `Namespace`
   * to prove a one-line decision.
   */
  async joinPlaneRoom(
    socket: { join: (room: string) => void },
    userId: string,
    requested: unknown,
  ): Promise<void> {
    if (!userId) {
      socket.join(StorageMigrationRoom.storageMigrationRoom(''))
      return
    }

    try {
      const workspace = await this.auth.resolvePlane(userId, requested)
      socket.join(StorageMigrationRoom.storageMigrationRoom(workspace))
    } catch (error) {
      logger.error({ err: error }, '[StorageMigration WS][room][error]:')
      socket.join(StorageMigrationRoom.storageMigrationRoom(''))
    }
  }
}
