import { fromAny } from '@total-typescript/shoehorn'
import type { Socket } from 'socket.io-client'
import { io } from 'socket.io-client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as Http from '#/integrations/tanstack-query/http'
import {
  leaveLostSession,
  renewSession,
} from '#/integrations/tanstack-query/http'
import {
  disconnectAllSockets,
  openSocket,
  reopenSockets,
  socketsClosed,
  trackSocket,
} from '#/lib/socket-registry'

vi.mock('socket.io-client', () => ({ io: vi.fn() }))

// `HTTPErrorCode` comes real: the registry reads the renewable handshake codes from it.
vi.mock('#/integrations/tanstack-query/http', async (importOriginal) => {
  const actual = await importOriginal<typeof Http>()
  return {
    HTTPErrorCode: actual.HTTPErrorCode,
    renewSession: vi.fn(),
    leaveLostSession: vi.fn(),
  }
})

const ioMock = vi.mocked(io)
const renewMock = vi.mocked(renewSession)
const leaveMock = vi.mocked(leaveLostSession)

function fakeSocket(): {
  socket: Socket
  disconnect: ReturnType<typeof vi.fn>
} {
  const disconnect = vi.fn()
  const socket: Pick<Socket, 'disconnect'> = { disconnect }
  // The registry only calls `disconnect`; the rest of Socket does not enter the test.
  return {
    socket: fromAny<Socket, unknown>(
      Object.assign(Object.create(null), socket),
    ),
    disconnect,
  }
}

describe('socket-registry (AUTH-06)', () => {
  it('after sign-out no socket opens until the next login (CMP-05)', () => {
    reopenSockets()
    expect(socketsClosed()).toBe(false)
    disconnectAllSockets()
    expect(socketsClosed()).toBe(true)
    reopenSockets()
    expect(socketsClosed()).toBe(false)
  })

  it('sign-out closes the live sockets, and the one that already left the registry stays out', () => {
    const a = fakeSocket()
    const b = fakeSocket()
    trackSocket(a.socket)
    const untrackB = trackSocket(b.socket)
    untrackB()

    disconnectAllSockets()
    disconnectAllSockets()

    expect(a.disconnect).toHaveBeenCalledTimes(1)
    expect(b.disconnect).not.toHaveBeenCalled()
  })
})

type Listener = (payload?: unknown) => void

/**
 * A socket that records listeners and lets the test fire lifecycle events.
 * `active` mirrors the client: false after a middleware refusal, true while
 * the Manager is rescheduling a transport failure.
 */
function handshakeSocket(): {
  socket: Socket
  connect: ReturnType<typeof vi.fn>
  fire: (event: string, payload?: unknown) => void
  setActive: (value: boolean) => void
} {
  const listeners = new Map<string, Array<Listener>>()
  const connect = vi.fn()
  const state = { active: false }
  const fake = {
    get active(): boolean {
      return state.active
    },
    connect,
    disconnect: vi.fn(),
    on(event: string, listener: Listener): void {
      listeners.set(event, [...(listeners.get(event) ?? []), listener])
    },
  }
  return {
    socket: fromAny<Socket, unknown>(Object.assign(Object.create(null), fake)),
    connect,
    fire: (event, payload): void => {
      for (const listener of listeners.get(event) ?? []) listener(payload)
    },
    setActive: (value): void => {
      state.active = value
    },
  }
}

/** A handshake refusal as the auth middleware sends it: the code in err.data. */
function refusal(code: string): Error {
  return Object.assign(new Error('Recusado'), { data: { code } })
}

function openRejectable(): ReturnType<typeof handshakeSocket> & {
  close: () => void
} {
  const fake = handshakeSocket()
  ioMock.mockReturnValue(fake.socket)
  const { close } = openSocket('http://api.test/notifications', 'w1')
  return { ...fake, close }
}

describe('socket-registry: handshake refused by the auth middleware', () => {
  beforeEach(() => {
    reopenSockets()
    ioMock.mockReset()
    renewMock.mockReset()
    leaveMock.mockReset()
  })

  it('renews on the AUTHENTICATION_REQUIRED code in err.data, whatever the message', async () => {
    renewMock.mockResolvedValue(undefined)
    const fake = openRejectable()

    fake.fire(
      'connect_error',
      Object.assign(new Error('mensagem nova'), {
        data: { code: 'AUTHENTICATION_REQUIRED' },
      }),
    )

    await vi.waitFor(() => expect(fake.connect).toHaveBeenCalledTimes(1))
    expect(renewMock).toHaveBeenCalledTimes(1)
  })

  it('goes by the code when there is one: FORBIDDEN does not renew', async () => {
    const fake = openRejectable()

    fake.fire(
      'connect_error',
      Object.assign(new Error('Token inválido.'), {
        data: { code: 'FORBIDDEN' },
      }),
    )
    await Promise.resolve()

    expect(renewMock).not.toHaveBeenCalled()
    expect(fake.connect).not.toHaveBeenCalled()
  })

  it('renews the session once and reconnects on an expired-token refusal', async () => {
    renewMock.mockResolvedValue(undefined)
    const fake = openRejectable()

    fake.fire('connect_error', refusal('AUTHENTICATION_REQUIRED'))
    fake.fire('connect_error', refusal('AUTHENTICATION_REQUIRED'))

    await vi.waitFor(() => expect(fake.connect).toHaveBeenCalledTimes(1))
    expect(renewMock).toHaveBeenCalledTimes(1)
    expect(leaveMock).not.toHaveBeenCalled()
  })

  it('does not renew again until a connection succeeds (no loop)', async () => {
    renewMock.mockResolvedValue(undefined)
    const fake = openRejectable()

    fake.fire('connect_error', refusal('SESSION_REVOKED'))
    await vi.waitFor(() => expect(fake.connect).toHaveBeenCalledTimes(1))
    fake.fire('connect_error', refusal('SESSION_REVOKED'))
    await Promise.resolve()
    expect(renewMock).toHaveBeenCalledTimes(1)

    fake.fire('connect')
    fake.fire('connect_error', refusal('AUTHENTICATION_REQUIRED'))
    await vi.waitFor(() => expect(fake.connect).toHaveBeenCalledTimes(2))
    expect(renewMock).toHaveBeenCalledTimes(2)
  })

  it('takes the lost-session path when the renewal fails', async () => {
    const refused = new Error('Invalid refresh token')
    renewMock.mockRejectedValue(refused)
    const fake = openRejectable()

    fake.fire('connect_error', refusal('AUTHENTICATION_REQUIRED'))

    await vi.waitFor(() => expect(leaveMock).toHaveBeenCalledWith(refused))
    expect(fake.connect).not.toHaveBeenCalled()
  })

  it('leaves transport failures to the default reconnection', async () => {
    const fake = openRejectable()
    fake.setActive(true)

    fake.fire('connect_error', new Error('xhr poll error'))
    await Promise.resolve()

    expect(renewMock).not.toHaveBeenCalled()
    expect(fake.connect).not.toHaveBeenCalled()
  })

  it('never reads the message: a pt-BR refusal without code does not renew', async () => {
    const fake = openRejectable()

    fake.fire('connect_error', new Error('Token inválido.'))
    await Promise.resolve()

    expect(renewMock).not.toHaveBeenCalled()
    expect(fake.connect).not.toHaveBeenCalled()
  })

  it('ignores refusals a new token does not fix', async () => {
    const fake = openRejectable()

    fake.fire('connect_error', new Error('Acesso negado.'))
    await Promise.resolve()

    expect(renewMock).not.toHaveBeenCalled()
    expect(fake.connect).not.toHaveBeenCalled()
  })

  it('does not reconnect a socket closed during the renewal', async () => {
    let finish: () => void = () => undefined
    renewMock.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve
      }),
    )
    const fake = openRejectable()

    fake.fire('connect_error', refusal('AUTHENTICATION_REQUIRED'))
    fake.close()
    finish()
    await vi.waitFor(() => expect(renewMock).toHaveBeenCalledTimes(1))
    await Promise.resolve()

    expect(fake.connect).not.toHaveBeenCalled()
  })
})
