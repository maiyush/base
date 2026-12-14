import type { Namespace } from 'socket.io'

import type { NotificationEventPayload } from './notification-socket.contract'
import { NotificationSocketContract } from './notification-socket.contract'

/** One push the fake took, as the online client would get it. */
export type NotificationSocketPush = {
  readonly userId: string
  readonly event: keyof NotificationEventPayload
  readonly payload: unknown
}

/**
 * The `/notifications` socket for unit specs: keeps every push, in order,
 * instead of reaching a room (`domain.md` §10, double only at the boundary).
 */
export class NotificationSocketFake extends NotificationSocketContract {
  readonly pushed: NotificationSocketPush[] = []

  init(): Namespace {
    throw new Error('NotificationSocketFake has no server to attach to')
  }

  emitToUser<TEvent extends keyof NotificationEventPayload>(
    userId: string,
    event: TEvent,
    payload: NotificationEventPayload[TEvent],
  ): void {
    this.pushed.push({ userId, event, payload })
  }
}
