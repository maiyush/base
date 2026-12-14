import type {
  Either,
  Merge,
  RowPayload,
  RowRequesterSignals,
  RowWriteDocument,
} from '@lowcodejs/shared'
import { left, right, ROW_STATUS, TableSchemas } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Locale } from '#core/i18n'
import { TableRepository } from '#repositories/table/table.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import KanbanCommentMentionService from '#services/kanban-comment-mention/kanban-comment-mention.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowMemberNotificationService from '#services/row-member-notification/row-member-notification.service'
import type { RowWithTable } from '#services/row-projection/row-projection.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'
import RowWriteService from '#services/row-write/row-write.service'
import type { ScriptDocument } from '#services/script-execution/script-execution.contract'

/** Why the edit did not happen. A fact, not an HTTP response. */
export const ROW_EDIT_FAILURE = {
  /** The `slug` table does not exist or is in the trash. */
  TABLE_NOT_FOUND: 'TABLE_NOT_FOUND',
  /** The record does not exist, or vanished between the read and the write. */
  ROW_NOT_FOUND: 'ROW_NOT_FOUND',
  /** A contributor guest trying to edit a record of another owner. */
  OWN_ROW_ONLY: 'OWN_ROW_ONLY',
  /** A row guard denied the write; `reason` is its sentence. */
  WRITE_RESTRICTED: 'WRITE_RESTRICTED',
  /** The body did not pass field validation; `errors` per field. */
  INVALID: 'INVALID',
} as const

/** The refusals that create and edit have in common. */
export type RowCreateFailure =
  | { readonly code: typeof ROW_EDIT_FAILURE.TABLE_NOT_FOUND }
  | {
      readonly code: typeof ROW_EDIT_FAILURE.WRITE_RESTRICTED
      readonly reason: string | undefined
    }
  | {
      readonly code: typeof ROW_EDIT_FAILURE.INVALID
      readonly errors: Record<string, string>
    }

/** Those of create, plus the ones that only exist with a target record. */
export type RowEditFailure =
  | RowCreateFailure
  | { readonly code: typeof ROW_EDIT_FAILURE.ROW_NOT_FOUND }
  | { readonly code: typeof ROW_EDIT_FAILURE.OWN_ROW_ONLY }

/** A record to create on the `slug` table. */
export type RowCreateInput = Merge<
  {
    readonly slug: string
    readonly data: RowPayload
    /** The language of the `errors` sentences: that of the writer (`i18n.md` §3). */
    readonly locale?: Locale
  },
  RowRequesterSignals
>

/** A record to edit: the table by `slug`, the row by `_id`. */
export type RowEditInput = Merge<
  {
    readonly slug: string
    readonly _id: string
    readonly data: RowPayload
    readonly locale?: Locale
  },
  RowRequesterSignals
>

/**
 * Writing a record through the screen door: row guard, sanitization,
 * hidden fields, validation, password hash, `beforeSave` and member
 * notification (and, on edit, mentions).
 *
 * It lives here because use-cases of two modules do the same write: the row `create`
 * and the MCP `card_create` tool create; the row `update`, the
 * `bulk-update` (once per id, so each record ends up identical to one edited
 * alone) and the `card_update` tool edit. Before, the MCP injected the
 * route use-case, and feature imported feature.
 *
 * Returns the refusal reason, not the `HTTPException`: the translation lives in
 * `features/_shared.row-edit`, one function per method, where
 * `openapi:generate` reads the literal. The write refusal the row driver
 * throws on a link violation (RELATIONSHIP) keeps going up as an exception,
 * and the use-case returns it with the original `code`.
 */
@Service()
export default class RowEditService {
  constructor(
    private readonly rowService: RowService,
    private readonly secrecy: RowSecrecyService,
    private readonly rowWrite: RowWriteService,
    private readonly kanbanCommentMentionService: KanbanCommentMentionService,
    private readonly rowMemberNotificationService: RowMemberNotificationService,
    private readonly fieldVisibility: FieldVisibilityService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly tables: TableRepository,
  ) {}

  /** Creates published; the `data` of `input` is mutated (becomes a write document). */
  async create(
    input: RowCreateInput,
  ): Promise<Either<RowCreateFailure, RowWithTable>> {
    const table = await this.tables.activeDetailBySlug(input.slug)

    if (!table) return left({ code: ROW_EDIT_FAILURE.TABLE_NOT_FOUND })

    // Checks write permission (create) through the guard.
    const creatorId = input.actorUserId
    const tableId = table._id.toString()

    const ctx = await this.rowAccessGuard.resolveContext(creatorId)

    // The denial comes back as a reason, not through the guard `assertCanWrite`: the
    // 403 is written by the caller (`features/_shared.row-edit`).
    const writeDecision = await this.rowAccessGuard.composeWriteDecision(
      tableId,
      null,
      ctx,
      table,
      input.data,
      'create',
    )
    if (writeDecision.decision === 'deny') {
      return left({
        code: ROW_EDIT_FAILURE.WRITE_RESTRICTED,
        reason: writeDecision.reason,
      })
    }

    // Sanitizes the payload before validating/saving (e.g. forcing a visibility value).
    const body = input.data
    const sanitized = await this.rowAccessGuard.composeSanitize(
      tableId,
      body,
      ctx,
      table,
      'create',
      null,
    )
    // Copies the sanitized keys back to the mutable body.
    Object.assign(body, sanitized)

    // Discards writes to fields hidden in the form for the requester.
    const hidden = await this.fieldVisibility.hiddenSlugs({
      fields: table.fields,
      context: 'form',
      userId: creatorId,
      isOwner: input.__isOwner,
      isAdministrator: input.__isAdministrator,
    })
    this.fieldVisibility.project(body, hidden)

    // USER/USER_GROUP fields with the flag: writes the logged user (or their
    // groups) when no id comes in the input. Runs before validation so a
    // required field with the flag passes.
    await this.rowWrite.applyUserSelfFill(body, table.fields, creatorId)

    // What the requester does not see in the form is not demanded from them: the value
    // was already discarded above, and requiring it gave a dead-end 422.
    const writableFields = (table.fields ?? []).filter(
      (field) => !hidden.has(field.slug),
    )

    const invalid =
      (await this.rowWrite.validateWrite(body, table, writableFields, {
        locale: input.locale,
      })) ??
      (await this.rowWrite.foreignUsers({
        payload: body,
        fields: writableFields,
        groups: table.groups,
      })) ??
      (await this.rowWrite.foreignFiles({
        table,
        payload: body,
        fields: writableFields,
        groups: table.groups,
        actorUserId: input.actorUserId,
      }))
    if (invalid)
      return left({ code: ROW_EDIT_FAILURE.INVALID, errors: invalid })

    await this.rowWrite.assignSharedSlug(body, table)

    await this.secrecy.hashRow(body, table)

    const createData: RowWriteDocument = {
      ...body,
      creator: input.actorUserId ?? null,
      // Mirrors creator into updater so that "Modificado por" shows
      // right after creation, without needing a subsequent PUT.
      updater: input.actorUserId ?? null,
      // Saving through create publishes the record (source of truth = status).
      status: ROW_STATUS.PUBLISHED,
      draftAt: null,
      trashedAt: null,
    }

    const beforeSaveCode = table.methods?.beforeSave?.code
    if (beforeSaveCode) {
      await this.rowWrite.runBeforeSave({
        table,
        code: beforeSaveCode,
        source: createData,
        target: createData,
        previous: null,
        actorUserId: creatorId,
        isNew: true,
      })
    }

    // A required field the requester does not see in the form cannot be
    // demanded by the stored shape either: the draft store (all optional)
    // writes; the visible ones already went through `validatePayload`.
    let writeTable = table
    if (table.fields.some((field) => field.required && hidden.has(field.slug)))
      writeTable = TableSchemas.draft(table)

    const row = await this.rowService.create({
      table: writeTable,
      data: createData,
      beforeSaveDone: Boolean(table.methods?.beforeSave?.code),
    })

    await this.rowMemberNotificationService.notifyNewMembers({
      table,
      previousRow: null,
      nextRow: row,
      actorUserId: creatorId ?? '',
    })

    // The reader projection (detail) belongs to the use-case: `RowProjectionService`.
    return right({ row, table })
  }

  /** Edits; the `data` of `input` is mutated (the body becomes a write document). */
  async update(
    input: RowEditInput,
  ): Promise<Either<RowEditFailure, RowWithTable>> {
    const table = await this.tables.activeDetailBySlug(input.slug)

    if (!table) return left({ code: ROW_EDIT_FAILURE.TABLE_NOT_FOUND })

    // Loads currentRow only once: it serves the guard (canWrite/sanitize), the
    // owner check and the beforeSave `previous`.
    //
    // The full populate (relations up to depth 3) only matters for the
    // script, which sees `previous` with the fields resolved. Guard, sanitize
    // and the member notification only read scalars (creator, createdAt,
    // validity dates, visibility and USER field ids, already flattened into
    // string by transformRow): without a script, populating here is wasted
    // work on every card edit.
    const hasBeforeSave = Boolean(table.methods?.beforeSave?.code)
    // Read decision before the 403s below: a row the actor cannot read answers
    // exactly as a missing one, so OWN_ROW_ONLY/WRITE_RESTRICTED never confirm it exists.
    const readable = await this.rowAccessGuard.findReadableRow({
      table,
      _id: input._id,
      actorUserId: input.actorUserId,
      populate: hasBeforeSave,
    })

    if (readable.isLeft()) return left({ code: ROW_EDIT_FAILURE.ROW_NOT_FOUND })
    const currentRow = readable.value

    // A contributor guest (__ownOnly) only edits the record they created.
    const actorUserId = input.actorUserId
    if (
      input.__ownOnly &&
      !this.rowAccessGuard.ownsRow(currentRow, actorUserId)
    )
      return left({ code: ROW_EDIT_FAILURE.OWN_ROW_ONLY })

    // Checks write permission (update) through the guard.
    const tableId = table._id.toString()
    const ctx = await this.rowAccessGuard.resolveContext(actorUserId)

    // The denial comes back as a reason, not through the guard `assertCanWrite`: the
    // 403 is written by each use-case that calls this service.
    const writeDecision = await this.rowAccessGuard.composeWriteDecision(
      tableId,
      currentRow,
      ctx,
      table,
      input.data,
      'update',
    )
    if (writeDecision.decision === 'deny') {
      return left({
        code: ROW_EDIT_FAILURE.WRITE_RESTRICTED,
        reason: writeDecision.reason,
      })
    }

    // Sanitizes the payload (e.g. preserving the visibility value when not allowed).
    const body = input.data
    const sanitized = await this.rowAccessGuard.composeSanitize(
      tableId,
      body,
      ctx,
      table,
      'update',
      currentRow,
    )
    Object.assign(body, sanitized)

    // Discards writes to fields hidden in the form for the requester.
    const hidden = await this.fieldVisibility.hiddenSlugs({
      fields: table.fields,
      context: 'form',
      userId: actorUserId,
      isOwner: input.__isOwner,
      isAdministrator: input.__isAdministrator,
    })
    this.fieldVisibility.project(body, hidden)

    // USER/USER_GROUP fields with the flag: writes the logged user (or their
    // groups) when no id comes in the input. Runs before validation (same
    // rule as create).
    await this.rowWrite.applyUserSelfFill(body, table.fields, actorUserId)

    // Partial update (skipMissing) and uniqueness ignoring the row itself.
    const invalid =
      (await this.rowWrite.validateWrite(body, table, table.fields, {
        skipMissing: true,
        currentRowId: input._id,
        locale: input.locale,
      })) ??
      (await this.rowWrite.foreignUsers({
        payload: body,
        fields: table.fields,
        groups: table.groups,
        current: currentRow,
      })) ??
      (await this.rowWrite.foreignFiles({
        table,
        payload: body,
        fields: table.fields,
        groups: table.groups,
        current: currentRow,
        actorUserId,
      }))
    if (invalid)
      return left({ code: ROW_EDIT_FAILURE.INVALID, errors: invalid })

    // Gemeo do `create`: ver `RowWriteService.assignSharedSlug`.
    await this.rowWrite.assignSharedSlug(body, table, input._id)

    this.secrecy.stripMaskedPasswords(body, table.fields)
    await this.secrecy.hashRow(body, table)

    // From here on what follows is a write document, no longer a payload:
    // the `beforeSave` and the audit natives write into it.
    const updateData: RowWriteDocument = { ...body }

    const beforeSaveCode = table.methods?.beforeSave?.code
    if (beforeSaveCode) {
      // `currentRow` was already loaded (with populate) above: the script sees
      // the read row with the body on top, and `previous` is it.
      const mergedData: ScriptDocument = { ...currentRow, ...body }
      await this.rowWrite.runBeforeSave({
        table,
        code: beforeSaveCode,
        source: mergedData,
        target: updateData,
        previous: currentRow,
        actorUserId: actorUserId,
        isNew: false,
      })
    }

    // Native audit: records who made the last change (UPDATER).
    // updatedAt is stamped by the collection on every update.
    // Mirrors the behavior of `creator` (CREATOR) on create.
    updateData.updater = actorUserId ?? null

    // The act of saving through update publishes the record (draft -> published).
    // It does not touch trashedAt: the trash is controlled by the trash endpoints.
    updateData.status = ROW_STATUS.PUBLISHED
    updateData.draftAt = null

    // `creator` is immutable on update and `trashedAt` only changes through the trash
    // endpoints: both leave the `$set`. The body no longer brings them (the payload
    // validator refuses a native from the client), but the `beforeSave` merge copies the
    // whole row into `updateData` -- and there the populated `creator`
    // would come back flattened by `RowValues.toWriteValue`.
    delete updateData.creator
    delete updateData.trashedAt

    const previousRow = currentRow

    const row = await this.rowService.update({
      table,
      _id: input._id,
      data: updateData,
      afterSave: true,
    })

    if (!row) return left({ code: ROW_EDIT_FAILURE.ROW_NOT_FOUND })

    await this.rowMemberNotificationService.notifyNewMembers({
      table,
      previousRow,
      nextRow: row,
      actorUserId: actorUserId ?? '',
    })

    const mentionResult =
      await this.kanbanCommentMentionService.notifyNewMentions({
        table,
        row,
        actorUserId: actorUserId ?? '',
      })

    let finalRow = row
    if (mentionResult.changed && mentionResult.data) {
      const updatedRow = await this.rowService.update({
        table,
        _id: input._id,
        data: mentionResult.data,
      })
      if (updatedRow) finalRow = updatedRow
    }

    // The reader projection (detail) belongs to the use-case: `RowProjectionService`.
    return right({ row: finalRow, table })
  }
}
