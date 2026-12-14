import { describe, expect, it } from 'vitest'

import {
  ImportTableSocketContract,
  TABLE_IMPORT_EVENT,
} from './import-table-socket.contract'
import { ImportTableSocketFake } from './import-table-socket.fake'

const ERROR = { job_id: 'j-1', message: 'falhou' }

describe('ImportTableSocketFake', () => {
  it('honours the contract: it is an ImportTableSocketContract', () => {
    expect(new ImportTableSocketFake()).toBeInstanceOf(
      ImportTableSocketContract,
    )
  })

  it('records each emit in order, for the user room', () => {
    const socket = new ImportTableSocketFake()

    socket.emit('u-1', TABLE_IMPORT_EVENT.ERROR, ERROR)

    expect(socket.events).toEqual([
      { userId: 'u-1', event: TABLE_IMPORT_EVENT.ERROR, payload: ERROR },
    ])
  })

  it('drops an emit without a user, like the real namespace', () => {
    const socket = new ImportTableSocketFake()

    socket.emit(undefined, TABLE_IMPORT_EVENT.ERROR, ERROR)

    expect(socket.events).toEqual([])
  })
})
