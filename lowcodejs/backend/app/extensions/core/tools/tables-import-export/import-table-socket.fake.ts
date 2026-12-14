import type {
  TableImportEvent,
  TableImportEventPayload,
} from './import-table-socket.contract'
import { ImportTableSocketContract } from './import-table-socket.contract'

/** One event the import emitted, as the user's room would receive it. */
export type EmittedImportEvent = Readonly<{
  userId: string
  event: TableImportEvent
  payload: TableImportEventPayload
}>

/**
 * The import feed in memory, for unit specs (`domain.md` §10): no socket.io.
 * `events` holds what the user's room would receive, in order; an emit without
 * `userId` is dropped, like the real one.
 */
export class ImportTableSocketFake extends ImportTableSocketContract {
  readonly events: EmittedImportEvent[] = []

  init(): ReturnType<ImportTableSocketContract['init']> {
    throw new Error('ImportTableSocketFake has no socket.io namespace')
  }

  emit(
    userId: string | undefined,
    event: TableImportEvent,
    payload: TableImportEventPayload,
  ): void {
    if (!userId) return
    this.events.push({ userId, event, payload })
  }
}
