import {
  left,
  right,
  TABLE_PERMISSION,
  ImportDelimiters,
  TABLE_IMPORT_ON_MISSING,
  TABLE_IMPORT_RELATION_MODE,
} from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  TableImportColumnConfig,
  ValueOf,
  TableImportCommitBody,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { TableImport } from '#domain/table-import/table-import.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableIdDenialException } from '#features/_shared.access-refusal'
import {
  tableImportNoFieldsException,
  tableImportNotFoundException,
  tableImportPlanException,
} from '#features/workspace/table-imports/_shared.table-import-refusal'
import type { WorkspaceTableImportErrorsCsvPayload } from '#features/workspace/table-imports/table-imports.validator'
import { TableImportRepository } from '#repositories/table-import/table-import.repository'
import { FileImportQueueContract } from '#services/file-import-queue/file-import-queue.contract'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'

type Payload = Merge<
  TableImportCommitBody,
  WorkspaceTableImportErrorsCsvPayload
>

type CommitColumn = TableImportCommitBody['columns'][number]

type CommitOutput = { importId: string; jobId: string }

type Response = Either<HTTPException, CommitOutput>

@Service()
export default class WorkspaceTableImportCommitUseCase {
  constructor(
    private readonly queue: FileImportQueueContract,
    private readonly permission: PermissionService,
    private readonly tableImports: TableImportRepository,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Each `relation.targetTableId` cited in the body goes through the same access
   * decision the route would apply if that were the `:slug` table.
   *
   * The real guard lives in `relation-target-resolver` -- it is the sink, and the
   * worker gets there through other paths besides this one. This is the half that returns
   * 403 right away, instead of letting the operator discover the refusal in a job that
   * failed ten minutes later.
   */
  private async denyForeignRelationTargets(
    t: Translate,
    payload: Payload,
  ): Promise<HTTPException | null> {
    for (const column of payload.columns) {
      if (!column.included) continue

      const relation = column.relation
      if (!relation) continue
      if (relation.mode === TABLE_IMPORT_RELATION_MODE.CREATE_NEW) continue
      if (!relation.targetTableId) continue

      const required: Array<ValueOf<typeof TABLE_PERMISSION>> = [
        TABLE_PERMISSION.VIEW_ROW,
      ]
      if (relation.onMissing === TABLE_IMPORT_ON_MISSING.CREATE) {
        required.push(TABLE_PERMISSION.CREATE_ROW)
      }

      for (const requiredPermission of required) {
        const access = await this.permission.accessToTableId({
          tableId: relation.targetTableId,
          requiredPermission,
          userId: payload.actor.id,
          httpMethod: 'POST',
        })
        if (access.isLeft()) return tableIdDenialException(t, access.value)
      }
    }

    return null
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const scope = { id: payload.importId, owner: payload.actor.id }
      const tableImport = await this.tableImports.findOwned(scope)

      if (!tableImport) return left(tableImportNotFoundException(t))

      // The document keeps the **character**: it is what the worker uses to slice the
      // cell. The token only exists on the wire.
      const columns = payload.columns.map((column) =>
        this.toColumnConfig(column),
      )

      // Before the access guard, as always: without an included field the response
      // is the 400, even if the column points to a foreign table.
      const included = TableImport.requireIncluded(columns)
      if (included.isLeft())
        return left(tableImportNoFieldsException(t, included.value))

      const denied = await this.denyForeignRelationTargets(t, payload)
      if (denied) return left(denied)

      // The id is requested before `enqueue`: the claim below needs to
      // store it in the same operation that closes the door.
      const jobId = this.queue.nextJobId()

      const planned = tableImport.plan({
        listName: payload.listName,
        style: payload.style,
        selectedSheetId: payload.sheetId ?? null,
        headerRowIndex: payload.headerRowIndex,
        columns,
        jobId,
      })
      if (planned.isLeft())
        return left(tableImportPlanException(t, planned.value))

      // **Conditional claim**, and not a read followed by a write.
      //
      // Before, the `jobId` was only stored after `enqueue`, and the
      // idempotency guard read the document and decided. Two simultaneous requests
      // -- the double click on the "Importar" button is what that describes -- both read
      // the same state, both passed the guard and enqueued two
      // jobs: the same file imported twice, into two tables. The guard
      // also required `table` **and** `jobId`, and `table` is only stored by the worker
      // at the end, so a second POST before the job finished was not even
      // blocked.
      //
      // Now the `jobId` goes into the same write that requires `jobId: null`. Only
      // one request leaves here with the session; the other finds the job already
      // claimed and returns the same id.
      const claimed = await this.tableImports.claimPlan(tableImport)

      if (!claimed) {
        // Idempotent per session: whoever arrived later receives the job of whoever
        // arrived first, instead of a second import of the same file.
        const current = await this.tableImports.findOwned(scope)

        if (!current?.jobId) return left(tableImportNotFoundException(t))

        return right({ importId: tableImport.id, jobId: current.jobId })
      }

      // The queue is an external effect, outside a database transaction (`backend.md`
      // §4.11): the job starts running as soon as it goes in, and would read the claim
      // not yet committed. A single write (the claim, atomic); if the
      // queue refuses, it is given back, otherwise the session stayed locked
      // forever.
      try {
        // The plane does not go from here: whoever stamps it is `enqueue`, after the
        // spread, so the request body cannot forge another
        // environment.
        await this.queue.enqueue({
          importId: tableImport.id,
          actorUserId: payload.actor.id,
          // The language saved on the account, the job's one (`i18n.md` §3).
          locale: payload.actor.locale,
          workspace: null,
          jobId,
        })
      } catch (error) {
        await this.tableImports.releaseJob(tableImport.id)
        return this.failed(t, error)
      }

      return right({ importId: tableImport.id, jobId })
    } catch (error) {
      return this.failed(t, error)
    }
  }

  /** The action's `catch`: the known refusal as it came, the rest as 500. */
  private failed(t: Translate, error: unknown): Response {
    const known = ErrorTranslation.systemException(t, error)
    if (known) return left(known)
    logger.error({ err: error }, '[workspace/table-imports > commit][error]')
    return left(
      HTTPException.InternalServerError(
        t('common.server_error'),
        'WORKSPACE_TABLE_IMPORT_COMMIT_ERROR',
      ),
    )
  }

  /** The body column as the session keeps it: the separator becomes a character. */
  private toColumnConfig(column: CommitColumn): TableImportColumnConfig {
    let relation: TableImportColumnConfig['relation'] = null
    if (column.relation) {
      relation = {
        mode: column.relation.mode,
        targetTableId: column.relation.targetTableId ?? null,
        targetTableName: column.relation.targetTableName ?? null,
        matchFieldId: column.relation.matchFieldId ?? null,
        onMissing: column.relation.onMissing,
      }
    }

    return {
      index: column.index,
      name: column.name,
      type: column.type,
      format: column.format ?? null,
      included: column.included,
      multiple: column.multiple,
      normalizeCase: column.normalizeCase,
      delimiter: ImportDelimiters.char(column.delimiter),
      options: column.options,
      relation,
    }
  }
}
