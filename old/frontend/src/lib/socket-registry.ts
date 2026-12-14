import type { Socket } from 'socket.io-client'
import { io } from 'socket.io-client'

import {
  HTTPErrorCode,
  leaveLostSession,
  renewSession,
} from '#/integrations/tanstack-query/http'
import { shapeGuard } from '#/lib/payload-guard'

/**
 * The sockets open in this tab, so sign-out closes them **before**
 * dropping the session.
 *
 * Each socket hook (`use-*-socket`) closes its own on unmount, but on sign-out
 * the unmount comes after `POST /authentication/sign-out`: the server has already
 * discarded the engine.io session and the long-poll still going out
 * came back 400 "Session ID unknown" (AUTH-06).
 */
const live = new Set<Socket>()

/**
 * Closed by sign-out until the next login. The `signOut` `finally` clears the
 * workspace cookie, the hooks' `workspaceId` changes and the effect ran again
 * with the session still in the cache: a new socket opened after the POST and its
 * long-poll came back 400 "Session ID unknown" (AUTH-06, CMP-05). Account
 * switching and removal reload the document, and the module comes back open.
 */
let closed = false

/** The hooks ask before opening. */
export function socketsClosed(): boolean {
  return closed
}

/** O login seguinte reabre. */
export function reopenSockets(): void {
  closed = false
}

/** Registers the socket; returns what removes it from the registry (the hook cleanup). */
export function trackSocket(socket: Socket): () => void {
  live.add(socket)
  return (): void => {
    live.delete(socket)
  }
}

export function disconnectAllSockets(): void {
  closed = true
  for (const socket of live) socket.disconnect()
  live.clear()
}

/**
 * Opens the already registered socket, with the active plane in the handshake: that is what decides
 * which room the server puts this socket in. Without it the backend does not know whether the
 * tab is on the installation or in a workspace, and the event does not arrive. `close` is the
 * effect cleanup: removes it from the registry and disconnects.
 */
export function openSocket(
  url: string,
  workspaceId: string,
): { socket: Socket; close: () => void } {
  const socket = io(url, {
    auth: { workspace: workspaceId },
    withCredentials: true,
    path: '/socket.io',
  })
  const untrackSocket = trackSocket(socket)
  renewOnRejectedHandshake(socket)
  return {
    socket,
    close: (): void => {
      untrackSocket()
      socket.disconnect()
    },
  }
}

/**
 * The handshake refusals a refresh can fix, by the `code` the server middleware
 * puts in `err.data` (`backend/app/services/socket-auth/socket-auth.service.ts`;
 * https://socket.io/docs/v4/middlewares/#handling-middleware-error): a missing
 * or expired access cookie (`AUTHENTICATION_REQUIRED`) and a session the server
 * no longer accepts (`SESSION_REVOKED`, where the renewal itself fails and
 * takes the lost-session path). `FORBIDDEN` (missing privilege) and
 * `SERVER_ERROR` are left out on purpose: a new token changes neither.
 */
const RENEWABLE_HANDSHAKE_CODES: ReadonlySet<string> = new Set([
  HTTPErrorCode.AUTHENTICATION_REQUIRED,
  HTTPErrorCode.SESSION_REVOKED,
])

/**
 * Whether a handshake refusal is one a renewed session fixes. Only the `code`
 * counts: the message is UI text in the request language and is never compared
 * (`i18n.md` §3); a server without `err.data.code` is not renewed.
 */
function isRenewableRejection(error: Error): boolean {
  const code = handshakeRefusalCode(error)
  if (code === null) return false
  return RENEWABLE_HANDSHAKE_CODES.has(code)
}

/**
 * The `code` of `err.data`, or `null` when the server sent none. `connect_error`
 * is the boundary where the shape is checked: `data` is whatever the server put
 * on the error.
 */
function handshakeRefusalCode(error: Error): string | null {
  const data: unknown = Reflect.get(error, 'data')
  if (!isHandshakeRefusal(data)) return null
  return data.code
}

/** The `err.data` of a refused handshake: only a text `code` counts. */
const isHandshakeRefusal = shapeGuard<{ code: string }>({ code: 'string' })

/**
 * Renews the session when the server middleware refuses the handshake, then
 * reconnects.
 *
 * HTTP renews on 401 by itself (`send` in `http.ts`), but a socket.io handshake
 * carries the access cookie as is. When the middleware refuses it, the client
 * emits `connect_error` with `socket.active === false` and never retries on its
 * own: only a manual `socket.connect()` does
 * (https://socket.io/docs/v4/client-socket-instance/#connect_error). Without
 * this, notifications and job progress stayed dead until a reload once the
 * access token expired.
 *
 * `active === true` is a transport failure the Manager already reschedules
 * with its own backoff; that path is not touched. One renewal per failure
 * burst: the flag only resets on a successful `connect`, so a renewed token
 * that is refused again leaves the socket as it was instead of looping.
 */
function renewOnRejectedHandshake(socket: Socket): void {
  let renewalTried = false

  socket.on('connect', (): void => {
    renewalTried = false
  })

  socket.on('connect_error', (error: Error): void => {
    if (socket.active) return
    if (!isRenewableRejection(error)) return
    if (renewalTried) return
    renewalTried = true
    void reconnectWithRenewedSession(socket)
  })
}

/**
 * `renewSession` shares the single-flight queue of the HTTP refresh, so a
 * query hitting 401 at the same time does not present the rotated refresh
 * token twice. A failed renewal is a lost session and takes the same path as
 * HTTP. The socket is only reconnected if nobody closed it meanwhile (hook
 * cleanup or sign-out): reconnecting it then would leave it alive outside any
 * effect.
 */
async function reconnectWithRenewedSession(socket: Socket): Promise<void> {
  try {
    await renewSession()
  } catch (error) {
    leaveLostSession(error)
    return
  }
  if (closed || !live.has(socket)) return
  socket.connect()
}
