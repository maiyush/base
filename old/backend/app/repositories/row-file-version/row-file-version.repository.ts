import type { RowFileVersion } from '@lowcodejs/shared'

/** A version to store: the file that left the field and who made the swap. */
export type RowFileVersionInput = {
  readonly table: string
  readonly row: string
  readonly field: string
  readonly storage: string
  readonly author: string | null
}

/** The file of a field of a row. */
export type RowFileVersionTarget = {
  readonly table: string
  readonly row: string
  readonly field: string
}

/**
 * The previous versions of the rows' files (`domain.md` §5). No domain rule:
 * store, list and take off the list on restore. Ids only, never the loaded
 * references.
 */
export abstract class RowFileVersionRepository {
  /** Newest first. */
  abstract listOf(target: RowFileVersionTarget): Promise<RowFileVersion[]>

  /** The version `id`, only when it belongs to this file. */
  abstract findOf(
    target: RowFileVersionTarget,
    id: string,
  ): Promise<RowFileVersion | null>

  abstract add(input: RowFileVersionInput): Promise<void>

  abstract remove(id: string): Promise<void>
}
