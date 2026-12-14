import type { ErrorLog } from '#domain/error-log/error-log.entity'

/** The answer of `PATCH /error-logs/:id`: which entry, and where it stands now. */
export type ErrorLogResolutionView = {
  id: string
  resolved: boolean
}

/** ErrorLog entity → the response shapes of the error-log actions. */
export class ErrorLogPresenter {
  static resolution(errorLog: ErrorLog): ErrorLogResolutionView {
    const { id, resolved } = errorLog.snapshot()
    return { id, resolved }
  }
}
