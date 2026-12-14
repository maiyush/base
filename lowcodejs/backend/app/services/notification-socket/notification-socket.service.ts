import { Service } from 'fastify-decorators'
import type { Namespace, Server as SocketIOServer } from 'socket.io'

import { TenantScope } from '#core/tenant-scope'
import type { JwtDecoder } from '#services/socket-auth/socket-auth.contract'
import { SocketAuthContract } from '#services/socket-auth/socket-auth.contract'
import { SocketNamespaceBase } from '#services/socket-namespace/socket-namespace.service'

import type { NotificationEventPayload } from './notification-socket.contract'
import {
  NOTIFICATIONS_NAMESPACE,
  NotificationSocketContract,
} from './notification-socket.contract'

@Service()
export default class NotificationSocketService
  extends SocketNamespaceBase
  implements NotificationSocketContract
{
  constructor(private readonly auth: SocketAuthContract) {
    super()
  }

  protected create(io: SocketIOServer, decode: JwtDecoder): Namespace {
    const namespace = io.of(NOTIFICATIONS_NAMESPACE)

    this.auth.protect(namespace, decode)

    this.auth.joinUserRoom(namespace)

    return namespace
  }

  emitToUser<TEvent extends keyof NotificationEventPayload>(
    userId: string,
    event: TEvent,
    payload: NotificationEventPayload[TEvent],
  ): void {
    const namespace = this.namespace()
    if (!namespace) return

    namespace
      .to(TenantScope.userPlaneRoom(userId, TenantScope.currentWorkspaceId()))
      .emit(event, payload)
  }
}
