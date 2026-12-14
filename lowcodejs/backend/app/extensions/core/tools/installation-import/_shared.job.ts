import type { ImportJobFailure } from './ir.types'

/**
 * The failure stored in the job as the response shows it: missing `sourceId` and `field`
 * become `null`. The status (preview) and the report (complete) return the
 * same shape.
 */
export function failureView(failure: ImportJobFailure): ImportJobFailure {
  return {
    table: failure.table,
    sourceId: failure.sourceId ?? null,
    field: failure.field ?? null,
    message: failure.message,
  }
}
