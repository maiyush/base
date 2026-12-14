import { Service } from 'fastify-decorators'
import type { Namespace, Server as SocketIOServer } from 'socket.io'

import { TenantScope } from '#core/tenant-scope'
import type { JwtDecoder } from '#services/socket-auth/socket-auth.contract'
import { SocketAuthContract } from '#services/socket-auth/socket-auth.contract'
import { SocketNamespaceBase } from '#services/socket-namespace/socket-namespace.service'

import type {
  TableImportEvent,
  TableImportEventPayload,
} from './import-table-socket.contract'
import {
  ImportTableSocketContract,
  TABLE_IMPORT_NAMESPACE,
} from './import-table-socket.contract'

@Service()
export default class ImportTableSocketService
  extends SocketNamespaceBase
  implements ImportTableSocketContract
{
  constructor(private readonly auth: SocketAuthContract) {
    super()
  }

  protected create(io: SocketIOServer, decode: JwtDecoder): Namespace {
    const namespace = io.of(TABLE_IMPORT_NAMESPACE)

    this.auth.protect(namespace, decode)

    this.auth.joinUserRoom(namespace)

    return namespace
  }

  emit(
    userId: string | undefined,
    event: TableImportEvent,
    payload: TableImportEventPayload,
  ): void {
    const namespace = this.namespace()
    if (!namespace || !userId) return

    // The same room `socket-auth` puts the user in. Emitting to a raw
    // `user:<id>` never delivered anything: the real room carries the plane.
    namespace
      .to(TenantScope.userPlaneRoom(userId, TenantScope.currentWorkspaceId()))
      .emit(event, payload)
  }
}
