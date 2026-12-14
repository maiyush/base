import { createServer } from 'node:http'

import { Server, type Socket } from 'socket.io'
import { onTestFinished, vi } from 'vitest'

type Emitted = { event: string; payload: unknown }

/**
 * A real Socket.IO `Socket`, connected to a local server on an
 * ephemeral port through Node's native `WebSocket`: in the engine.io protocol
 * (v4) the `40` packet opens the default namespace, and the server's `connection`
 * delivers the socket. Instead of the partial double with `as`: the spec gets the whole
 * type, and what it measures (emitting, disconnecting) is the real behavior.
 *
 * `cookie` goes into `handshake.headers` before the socket is delivered, as
 * the browser would send it. The closing is registered at the end of the case.
 */
export async function connectedSocket(
  options: { cookie?: string } = {},
): Promise<{
  socket: Socket
  emitted: () => Array<Emitted>
  /** Emits an event from the client side, as the browser would. */
  send: (event: string, payload: unknown) => void
}> {
  const http = createServer()
  const io = new Server(http)
  await new Promise<void>((resolve) => {
    http.listen(0, '127.0.0.1', resolve)
  })
  const address = http.address()
  if (!address || typeof address === 'string') {
    throw new Error('[socket.helper] servidor sem porta')
  }

  const connection = new Promise<Socket>((resolve) => {
    io.once('connection', resolve)
  })
  const client = new WebSocket(
    `ws://127.0.0.1:${address.port}/socket.io/?EIO=4&transport=websocket`,
  )
  client.addEventListener('message', (event) => {
    const packet = String(event.data)
    // `0` is the engine.io open; `2` is the ping, answered with `3`.
    if (packet.startsWith('0')) client.send('40')
    if (packet === '2') client.send('3')
  })

  const socket = await connection
  if (options.cookie) socket.handshake.headers.cookie = options.cookie

  // What the handler emits is recorded and goes on to the real client.
  const emit = vi.spyOn(socket, 'emit')

  onTestFinished(async () => {
    client.close()
    await io.close()
  })

  return {
    socket,
    emitted: (): Array<Emitted> =>
      emit.mock.calls.map(([event, payload]) => ({
        event: String(event),
        payload,
      })),
    // `42` is a Socket.IO EVENT in the default namespace: `["event", payload]`.
    send: (event, payload): void => {
      client.send(`42${JSON.stringify([event, payload])}`)
    },
  }
}
