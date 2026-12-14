import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { cleanDatabase, createIsolatedPair } from '#tests/auth-fixtures'

import { StorageMigrationRoom } from './storage-migration-socket.contract'
import StorageMigrationSocketService from './storage-migration-socket.service'

const INSTALLATION_ROOM = StorageMigrationRoom.storageMigrationRoom('')

/**
 * The storage migration namespace room comes from the authorized plan.
 *
 * The socket joined straight the room of the id that came in the handshake, and the comment
 * said `protect` had already checked it — it had not: `protect` reads the cookie
 * and the role, and never looks at `auth.workspace`. The worker emits the `filename`, `_id` and
 * error message of each file through that room.
 *
 * The exercise is through `joinPlaneRoom` with a fake socket: `connection` is
 * a Socket.IO callback, and going through it would require a double of a whole
 * `Namespace` to prove a one-line decision.
 */
describe('E2E Storage Migration Socket Room', () => {
  // Resolved from the container, not built by hand: the dependencies of this service
  // change, and a `new` with the whole tree written here breaks the spec whenever
  // one of them gets an argument.
  function makeService(): StorageMigrationSocketService {
    return getInstanceByToken<StorageMigrationSocketService>(
      StorageMigrationSocketService,
    )
  }

  function fakeSocket(): { join: (room: string) => void; rooms: string[] } {
    const rooms: string[] = []
    return { rooms, join: (room: string): void => void rooms.push(room) }
  }

  beforeEach(async () => {
    await cleanDatabase()
  })

  it('joins the room of the own environment', async () => {
    const { alpha } = await createIsolatedPair('migration', [])
    const socket = fakeSocket()

    await makeService().joinPlaneRoom(
      socket,
      alpha.member.user._id,
      alpha.workspace._id,
    )

    expect(socket.rooms).toEqual([
      StorageMigrationRoom.storageMigrationRoom(alpha.workspace._id),
    ])
  })

  it('asking for the neighbor environment falls into the installation', async () => {
    const { alpha, beta } = await createIsolatedPair('migration', [])
    const socket = fakeSocket()

    await makeService().joinPlaneRoom(
      socket,
      alpha.member.user._id,
      beta.workspace._id,
    )

    expect(socket.rooms).toEqual([INSTALLATION_ROOM])
    expect(socket.rooms).not.toContain(
      StorageMigrationRoom.storageMigrationRoom(beta.workspace._id),
    )
  })

  it('a query operator in place of the id falls into the installation', async () => {
    const { alpha } = await createIsolatedPair('migration', [])
    const socket = fakeSocket()

    await makeService().joinPlaneRoom(socket, alpha.member.user._id, {
      $ne: null,
    })

    expect(socket.rooms).toEqual([INSTALLATION_ROOM])
  })

  it('a socket without an account in the token falls into the installation', async () => {
    const { alpha } = await createIsolatedPair('migration', [])
    const socket = fakeSocket()

    await makeService().joinPlaneRoom(socket, '', alpha.workspace._id)

    expect(socket.rooms).toEqual([INSTALLATION_ROOM])
  })
})
