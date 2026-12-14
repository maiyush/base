import {
  FIELD_TYPE,
  ROW_FILE_BATCH_ARCHIVE_EXTENSION,
  ROW_FILE_BATCH_MAX_BYTES,
  ROW_FILE_BATCH_STATUS,
} from '@lowcodejs/shared'
import type {
  Field,
  RowFileBatchCounters,
  RowFileBatchEntry,
  TRowFileBatchStatus,
} from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'

import type {
  RowFileBatchArchiveError,
  RowFileBatchEntryError,
  RowFileBatchFieldError,
  RowFileBatchFillError,
  RowFileBatchFolderError,
} from './row-file-batch.errors'

export type RowFileBatchProps = {
  readonly id: string
  /** The target table; the batch only creates rows in it. */
  readonly table: string
  /** The raw `.zip` as a Storage document; null on the pre-signed path. */
  readonly archiveStorage: string | null
  entries: RowFileBatchEntry[]
  titleFieldId: string | null
  fileFieldId: string | null
  /** The CATEGORY that every row of the batch gets `categoryIds` in (a folder). */
  categoryFieldId: string | null
  categoryIds: string[]
  /** From the JWT, never from the request body. */
  readonly owner: string
  readonly status: TRowFileBatchStatus
  /** Set on commit; it is what makes the commit idempotent. */
  readonly jobId: string | null
  /** The client's `Idempotency-Key` of the loose-files commit. */
  readonly idempotencyKey: string | null
  counters: RowFileBatchCounters
}

/** What a new batch is born with; the rest follows from it. */
export type RowFileBatchCreateInput = {
  readonly id: string
  readonly table: string
  readonly owner: string
  readonly entries: RowFileBatchEntry[]
  readonly archiveStorage?: string | null
  readonly titleFieldId?: string | null
  readonly fileFieldId?: string | null
  readonly categoryFieldId?: string | null
  readonly categoryIds?: string[]
  readonly idempotencyKey?: string | null
}

/** What a commit decides: the entries that become rows and where each part goes. */
export type RowFileBatchPlan = {
  readonly entries: RowFileBatchEntry[]
  readonly titleFieldId: string
  readonly fileFieldId: string
  readonly categoryFieldId?: string | null
  readonly categoryIds?: string[]
}

/** The open folder the commit names: the CATEGORY field and its nodes. */
export type RowFileBatchFolder = {
  readonly categoryFieldId: string | null
  readonly categoryIds: string[]
}

/** The `.zip` as the upload route received it. */
export type RowFileBatchArchiveInput = {
  readonly filename: string
  /** Bytes of the received buffer. */
  readonly size: number
}

/** The two fields of the target table each row fills. */
export type RowFileBatchFields = {
  readonly titleField: Field
  readonly fileField: Field
}

/** One entry of the commit body: a path inside the `.zip` or an upload. */
export type RowFileBatchEntryRequest = {
  readonly path?: string | null
  readonly storage?: string | null
  readonly name: string
  readonly title: string
}

/** What proves the entries of a commit belong to the actor. */
export type RowFileBatchEntryProof = {
  /** The entries of the stored batch; empty on the loose-files path. */
  readonly known: ReadonlyArray<RowFileBatchEntry>
  /** The uploads of the actor among the ones the body names. */
  readonly owned: ReadonlySet<string>
}

/**
 * A file batch: a session in which each file becomes a Storage document and a
 * row of the table. The `.zip` route opens it with the archive's entries; the
 * commit plans it (or opens it, on the loose-files path) and hands it to the
 * queue. Persistence is the `RowFileBatchRepository`; the worker writes
 * progress and outcome through it.
 */
export class RowFileBatch {
  /**
   * The statuses in which the batch still takes progress. A late progress
   * write must never take a finished batch back to RUNNING: the screen would
   * wait for a bar that never completes.
   */
  static readonly PROGRESS_STATUSES: ReadonlyArray<TRowFileBatchStatus> = [
    ROW_FILE_BATCH_STATUS.PENDING,
    ROW_FILE_BATCH_STATUS.RUNNING,
  ]

  private constructor(private readonly props: RowFileBatchProps) {}

  /** Born PENDING, without a job, with nothing processed out of its entries. */
  static create(input: RowFileBatchCreateInput): RowFileBatch {
    return new RowFileBatch({
      id: input.id,
      table: input.table,
      owner: input.owner,
      archiveStorage: input.archiveStorage ?? null,
      entries: input.entries,
      titleFieldId: input.titleFieldId ?? null,
      fileFieldId: input.fileFieldId ?? null,
      categoryFieldId: input.categoryFieldId ?? null,
      categoryIds: input.categoryIds ?? [],
      status: ROW_FILE_BATCH_STATUS.PENDING,
      jobId: null,
      idempotencyKey: input.idempotencyKey ?? null,
      counters: RowFileBatch.freshCounters(input.entries),
    })
  }

  /** Rehydration by the repository. */
  static restore(props: RowFileBatchProps): RowFileBatch {
    return new RowFileBatch({ ...props })
  }

  /** A client key: 8 to 128 letters, digits, hyphens or underscores (a UUID fits). */
  static isIdempotencyKey(value: string): boolean {
    return /^[A-Za-z0-9_-]{8,128}$/.test(value)
  }

  /** The field types that take the title of the file. */
  static readonly TITLE_FIELD_TYPES: ReadonlySet<string> = new Set<string>([
    FIELD_TYPE.TEXT_SHORT,
    FIELD_TYPE.TEXT_LONG,
  ])

  /**
   * The `.zip` the upload route takes. The cap is checked on the buffer, not
   * by a route `bodyLimit`: that never reaches a multipart part, whose only cap
   * is the kernel's global one.
   */
  static acceptArchive(
    input: RowFileBatchArchiveInput,
  ): Either<RowFileBatchArchiveError, RowFileBatchArchiveInput> {
    const extension = input.filename.split('.').pop()?.toLowerCase() ?? ''
    if (extension !== ROW_FILE_BATCH_ARCHIVE_EXTENSION)
      return left({ code: 'ARCHIVE_EXTENSION_INVALID' })
    if (input.size === 0) return left({ code: 'ARCHIVE_EMPTY_FILE' })
    if (input.size > ROW_FILE_BATCH_MAX_BYTES)
      return left({ code: 'ARCHIVE_TOO_LARGE' })
    return right(input)
  }

  /** The live title (text) and file (FILE) fields the commit names. */
  static pickFields(
    fields: ReadonlyArray<Field>,
    ids: { readonly titleFieldId: string; readonly fileFieldId: string },
  ): Either<RowFileBatchFieldError, RowFileBatchFields> {
    const live = (id: string): Field | undefined =>
      fields.find((field) => field._id === id && !field.trashed)

    const titleField = live(ids.titleFieldId)
    if (!titleField || !RowFileBatch.TITLE_FIELD_TYPES.has(titleField.type))
      return left({ code: 'ROW_FILE_BATCH_TITLE_FIELD_INVALID' })

    const fileField = live(ids.fileFieldId)
    if (!fileField || fileField.type !== FIELD_TYPE.FILE)
      return left({ code: 'ROW_FILE_BATCH_FILE_FIELD_INVALID' })

    return right({ titleField, fileField })
  }

  /**
   * The open folder of the Documents layout: no field, no folder; a field
   * that is not a live CATEGORY of the table is refused. The nodes are checked
   * by the runner, which keeps only the ones still in the tree.
   */
  static pickFolder(
    fields: ReadonlyArray<Field>,
    ids: {
      readonly categoryFieldId?: string | null
      readonly categoryIds?: string[]
    },
  ): Either<RowFileBatchFolderError, RowFileBatchFolder> {
    if (!ids.categoryFieldId)
      return right({ categoryFieldId: null, categoryIds: [] })
    const field = fields.find(
      (entry) => entry._id === ids.categoryFieldId && !entry.trashed,
    )
    if (!field || field.type !== FIELD_TYPE.CATEGORY)
      return left({ code: 'ROW_FILE_BATCH_CATEGORY_FIELD_INVALID' })
    return right({
      categoryFieldId: field._id,
      categoryIds: ids.categoryIds ?? [],
    })
  }

  /**
   * A third required field makes **every** row fail on create: 500 identical
   * failures and a `PARTIAL` that lies. `requiresValue` is the row's own rule
   * (it does not demand REACTION, EVALUATION, HTML_CONTENT nor a relationship
   * the repeater manages), or this check refuses a batch the runner creates.
   */
  static ensureFillable(
    fields: ReadonlyArray<Field>,
    picked: RowFileBatchFields,
    requiresValue: (field: Field) => boolean,
  ): Either<RowFileBatchFillError, RowFileBatchFields> {
    const blocking = fields.filter(
      (field) =>
        field.required &&
        !field.trashed &&
        !field.native &&
        field._id !== picked.titleField._id &&
        field._id !== picked.fileField._id &&
        requiresValue(field),
    )
    if (blocking.length > 0)
      return left({
        code: 'ROW_FILE_BATCH_REQUIRED_FIELDS',
        names: blocking.map((field) => field.name),
      })
    return right(picked)
  }

  /**
   * The entries that become rows. The modal edits titles and drops lines, so
   * the body is the source, but **both forms need proof of ownership** (the
   * asymmetry between them was an IDOR): a `path` must exist in the stored
   * batch, or a forged body would extract any path of the `.zip`; a `storage`
   * must be the actor's own upload, or the id of someone else's attachment
   * would populate the row and the stale-batch sweep would delete it. No entry
   * twice: two rows sharing one document lose both attachments on one delete.
   * The unknown path and the alien upload are the same fact, so the answer
   * never confirms the document exists.
   */
  static admitEntries(
    items: ReadonlyArray<RowFileBatchEntryRequest>,
    proof: RowFileBatchEntryProof,
  ): Either<RowFileBatchEntryError, RowFileBatchEntry[]> {
    const used = new Set<string>()
    const knownPaths = new Map(
      proof.known
        .filter((entry) => entry.path)
        .map((entry) => [entry.path, entry]),
    )
    const entries: RowFileBatchEntry[] = []

    for (const item of items) {
      const key = item.path || item.storage
      if (!key)
        return left({ code: 'ROW_FILE_BATCH_ENTRY_EMPTY', name: item.name })
      if (used.has(key))
        return left({
          code: 'ROW_FILE_BATCH_ENTRY_DUPLICATED',
          name: item.name,
        })
      used.add(key)

      if (item.path) {
        const known = knownPaths.get(item.path)
        if (!known)
          return left({ code: 'ROW_FILE_BATCH_ENTRY_UNKNOWN', name: item.name })
        entries.push({ ...known, title: item.title })
        continue
      }

      if (!proof.owned.has(key))
        return left({ code: 'ROW_FILE_BATCH_ENTRY_UNKNOWN', name: item.name })
      entries.push({
        path: null,
        storage: key,
        name: item.name,
        title: item.title,
      })
    }

    return right(entries)
  }

  private static freshCounters(
    entries: ReadonlyArray<RowFileBatchEntry>,
  ): RowFileBatchCounters {
    return { processed: 0, total: entries.length, errors: 0 }
  }

  /**
   * The commit's plan replaces the entries and the fields, and the progress
   * starts over from the new entries.
   */
  plan(plan: RowFileBatchPlan): void {
    this.props.entries = plan.entries
    this.props.titleFieldId = plan.titleFieldId
    this.props.fileFieldId = plan.fileFieldId
    this.props.categoryFieldId = plan.categoryFieldId ?? null
    this.props.categoryIds = plan.categoryIds ?? []
    this.props.counters = RowFileBatch.freshCounters(plan.entries)
  }

  get id(): string {
    return this.props.id
  }

  /** The queued job, when a commit already handed the batch over. */
  get jobId(): string | null {
    return this.props.jobId
  }

  get entries(): ReadonlyArray<RowFileBatchEntry> {
    return this.props.entries
  }

  snapshot(): Readonly<RowFileBatchProps> {
    return { ...this.props }
  }
}
