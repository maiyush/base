import { type NOTIFICATION_EVENT } from '@lowcodejs/shared'
import type { Notification } from '@lowcodejs/shared'
import type { Namespace, Server as SocketIOServer } from 'socket.io'

import type { JwtDecoder } from '#services/socket-auth/socket-auth.contract'

export const NOTIFICATIONS_NAMESPACE = '/notifications'

/** Payload of each event. A total map: a new event without a payload does not compile. */
export type NotificationEventPayload = {
  [NOTIFICATION_EVENT.CREATED]: Notification
  [NOTIFICATION_EVENT.READ]: { _id: string }
  [NOTIFICATION_EVENT.READ_ALL]: { userId: string }
}

/**
 * `/notifications` namespace: per-user real-time feed. Each authenticated
 * socket joins the user room on the plan (`userPlaneRoom`), where
 * `NotificationService` emits.
 *
 * Events (server -> client): `notification:created`, `notification:read`,
 * `notification:read_all`.
 */
export abstract class NotificationSocketContract {
  abstract init(io: SocketIOServer, decode: JwtDecoder): Namespace

  /**
   * Delivers to the user room, on the current plan.
   *
   * Replaces the raw `namespace()`. With it, each producer rebuilt the room
   * name, the event name and the `if (namespace)` guard — four copies, and one
   * of them building the string by hand already produced the room `w:null`, where nobody
   * was. The room name comes from `userPlaneRoom`, single source; the plan comes from the
   * scope of the current execution, which is the same the client informed in the
   * handshake.
   *
   * Without a namespace up (context without an HTTP server) it is a no-op, not an error.
   */
  abstract emitToUser<TEvent extends keyof NotificationEventPayload>(
    userId: string,
    event: TEvent,
    payload: NotificationEventPayload[TEvent],
  ): void
}
