import { FIELD_TYPE } from '@lowcodejs/shared'

import type { SourceDocument } from './source-reader.contract'

/**
 * The plan's filter, in JSON, applied when reading the SOURCE.
 *
 * Single source: the same parser was written twice, byte by byte, in
 * `dry-run.service.ts` and in `import-executor.service.ts`.
 *
 * An invalid filter does not bring down the preview nor the job: it becomes "no filter", and the
 * operator sees the record total change.
 *
 * A top-level key starting with `$` is left out. The JSON is written by the operator and goes
 * straight to the source driver: `$where` runs JavaScript on the source server, and
 * `$expr`/`$function` reach the same place. A per-field predicate
 * (`{ "status": { "$ne": null } }`) does not use a top-level key with `$` and still
 * passes whole.
 */
export function parseSourceFilter(
  filter: string | null | undefined,
): SourceDocument {
  if (!filter) return {}

  try {
    const parsed: unknown = JSON.parse(filter)
    if (typeof parsed !== 'object') return {}
    if (parsed === null) return {}
    if (Array.isArray(parsed)) return {}

    return Object.fromEntries(
      Object.entries(parsed).filter(([key]) => !key.startsWith('$')),
    )
  } catch {
    return {}
  }
}

/**
 * Types whose stored value is a list of option ids, paired by label.
 *
 * The list was declared in three services of this tool; now it exists
 * only once. It receives `string` and not the enum on purpose: the type comes from the
 * SOURCE installation, which may be of any version.
 */
const OPTION_FIELD_TYPES: ReadonlyArray<string> = [
  FIELD_TYPE.DROPDOWN,
  FIELD_TYPE.CATEGORY,
]

export function isOptionFieldType(type: string): boolean {
  return OPTION_FIELD_TYPES.includes(type)
}
