import type { Table, RowCollectionDocument } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { ImportJobRepository } from '#extensions/core/tools/installation-import/repositories/import-job/import-job.repository'
import type { ImportJobPatch } from '#extensions/core/tools/installation-import/repositories/import-job/import-job.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { ObjectIds } from '#repositories/shared/object-id'
import { JobFailure } from '#services/queue-worker/queue-worker.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'

import { parseSourceFilter } from './_shared.source'
import ImportProvisionerService from './import-provisioner.service'
import type { ImportJobFailure, RunState } from './ir.types'
import type { ResolvedPlan, ResolvedPlanTable } from './plan-resolver.service'
import MongoPlanResolverService from './plan-resolver.service'
import type { SourceDocument } from './source-reader.contract'
import { SourceReaderContract } from './source-reader.contract'
import ImportValueTransformService from './value-transform.service'

/** What the worker passes from the queue to the executor. */
export type ImportRunPayload = {
  readonly jobId: string
  readonly planId: string
  readonly userId: string
}

/** The write of a source row: its id there and what it stores. */
type RowWrite = {
  sourceId: string
  values: RowCollectionDocument
}

/** Rows per write batch. */
const BATCH_SIZE = 500

/** Cap of the detailed log in the document; `errorCount` keeps counting everything. */
const MAX_LOGGED_ERRORS = 500

/**
 * Exceeded the failure limit; goes up to abort the whole job. A `JobFailure`, so
 * the job catch writes the reason in the owner language instead of the
 * generic "unexpected" sentence, which hid why the import stopped.
 */
class ErrorThresholdReached extends JobFailure {
  constructor(threshold: number) {
    super(
      { key: 'ext_core.ii_threshold_reached', params: { threshold } },
      'IMPORT_ERROR_THRESHOLD_REACHED',
    )
  }
}

/**
 * Runs a plan against the target.
 *
 * It is separate from the worker on purpose: the worker handles the queue, environment
 * scope and the BullMQ life cycle; this service is the import itself, and
 * it can be called directly in a test without starting Redis.
 *
 * Guarantees it keeps, in this order of priority:
 *
 * 1. **The source is never written.** Every read goes through `SourceHandle`, which
 *    has no write verb.
 * 2. **Nothing is deleted at the target.** `merge` mode, always: table, field and
 *    record are only created or updated.
 * 3. **Idempotency.** Table and field are looked up before creating; a record
 *    is stored with `upsert` by the `_source` key. Running the same plan twice
 *    updates, never duplicates.
 * 4. **Tolerance to dirt.** Each record failure is recorded and counted;
 *    the job only aborts when it exceeds the plan's `errorThreshold`.
 */
@Service()
export default class MongoImportExecutorService {
  constructor(
    private readonly resolver: MongoPlanResolverService,
    private readonly reader: SourceReaderContract,
    private readonly transform: ImportValueTransformService,
    private readonly rowStores: RowRepository,
    private readonly tableLifecycle: TableLifecycleService,
    private readonly provisioner: ImportProvisionerService,
    private readonly importJobs: ImportJobRepository,
  ) {}

  // ----------------------------------------------------------------
  // Estado do job
  // ----------------------------------------------------------------

  private async patchJob(jobId: string, patch: ImportJobPatch): Promise<void> {
    await this.importJobs.patch(jobId, patch)
  }

  private async flush(state: RunState): Promise<void> {
    await this.patchJob(state.jobId, {
      processed: state.processed,
      imported: state.imported,
      errorCount: state.errorCount,
      failures: state.errors,
      tablesCreated: state.tablesCreated,
      fieldsCreated: state.fieldsCreated,
    })
  }

  private record(state: RunState, error: ImportJobFailure): void {
    state.errorCount += 1
    if (state.errors.length < MAX_LOGGED_ERRORS) state.errors.push(error)

    // `>` and not `>=`: threshold 0 means "abort on the first failure", and the
    // first failure already made `errorCount` equal 1.
    if (state.errorCount > state.errorThreshold) {
      throw new ErrorThresholdReached(state.errorThreshold)
    }
  }

  // ----------------------------------------------------------------
  // Writing the rows
  // ----------------------------------------------------------------

  private buildRowOperation(
    t: Translate,
    table: ResolvedPlanTable,
    document: SourceDocument,
    state: RunState,
  ): RowWrite | null {
    const sourceId = ObjectIds.idOfOrNull(document._id) ?? ''

    if (!sourceId) {
      this.record(state, {
        table: table.planTable.source.slug,
        sourceId: null,
        field: null,
        message: t('ext_core.ii_source_without_id'),
      })
      return null
    }

    const values: RowCollectionDocument = {}
    let failed = false

    for (const mapping of table.mappings) {
      const outcome = this.transform.apply({
        raw: document[mapping.sourceSlug] ?? null,
        sourceType: '',
        target: mapping.target,
        valueMap: mapping.valueMap,
        transform: mapping.transform,
      })

      if (outcome.status === 'error') {
        failed = true
        this.record(state, {
          table: table.planTable.source.slug,
          sourceId,
          field: mapping.sourceSlug,
          message: t(outcome.reason ?? 'ext_core.ii_value_not_converted'),
        })
        continue
      }

      values[mapping.targetSlug] = outcome.value
    }

    // A row with a field in error does not go in halfway: storing only what worked
    // would produce a record that looks good and is not.
    if (failed) return null

    // TODO(out-of-scope): the table's user scripts (`beforeSave` /
    // `afterSave`, see `ScriptExecutionContract.rowHooks`) do **not** run here; the
    // write is the repository's batch upsert, on purpose. If one day the
    // import needs to fire automation, the path is to store row by
    // row through `create` and accept the cost (the script runs 12 thousand times).

    return { sourceId, values }
  }

  /**
   * TODO(out-of-scope): incremental migration. Today every execution sweeps the
   * whole source collection. To import only what changed since last time,
   * the job would need to keep a mark (the largest `updatedAt` seen, or a
   * change stream resume token) and filter the read by it.
   *
   * TODO(out-of-scope): automatic rollback. There is no undo: the mode is
   * `merge` and nothing is deleted, so reverting would mean removing what this
   * job created, which requires recording each created `_id` and telling what was an
   * insert from what was an update. Today the way back is manual.
   */
  private async importRows(
    t: Translate,
    table: ResolvedPlanTable,
    target: Table,
    plan: ResolvedPlan,
    state: RunState,
  ): Promise<void> {
    await this.tableLifecycle.ensureSourceIndex(target)

    const data = await this.reader.openData(t, plan.source)
    const filter = parseSourceFilter(table.planTable.filter)
    const collection = table.planTable.source.collection

    const connectionId = plan.plan.sourceConnectionId

    let batch: RowWrite[] = []

    const writeBatch = async (): Promise<void> => {
      if (batch.length === 0) return

      // The repository knows which database the table lives in; the collection cast and
      // `strict` preserve `_source` (`ROW_NATIVE_SPECS`).
      state.imported += await this.rowStores.importFromSource(target, {
        connectionId,
        collection,
        userId: state.userId,
        items: batch,
      })
      batch = []

      await this.flush(state)
    }

    for await (const document of data.stream(collection, filter, BATCH_SIZE)) {
      state.processed += 1

      const write = this.buildRowOperation(t, table, document, state)

      if (write) batch.push(write)
      if (batch.length >= BATCH_SIZE) await writeBatch()
    }

    await writeBatch()
  }

  // ----------------------------------------------------------------
  // Orquestracao
  // ----------------------------------------------------------------

  private async countTotal(
    t: Translate,
    tables: ResolvedPlanTable[],
    plan: ResolvedPlan,
  ): Promise<number> {
    const data = await this.reader.openData(t, plan.source)

    let total = 0
    for (const table of tables) {
      if (table.planTable.scope !== 'full') continue

      total += await data.countDocuments(
        table.planTable.source.collection,
        parseSourceFilter(table.planTable.filter),
      )
    }

    return total
  }

  private async runTable(
    t: Translate,
    table: ResolvedPlanTable,
    plan: ResolvedPlan,
    state: RunState,
  ): Promise<void> {
    await this.patchJob(state.jobId, {
      currentTable: table.planTable.source.slug,
      phase: 'table',
    })

    let target = await this.provisioner.ensureTable(table, state)

    if (table.planTable.scope === 'table') return

    await this.patchJob(state.jobId, { phase: 'table+fields' })
    target = await this.provisioner.ensureFields(table, target, state)

    if (table.planTable.scope !== 'full') return

    await this.patchJob(state.jobId, { phase: 'full' })
    await this.importRows(t, table, target, plan, state)
  }

  async run(t: Translate, payload: ImportRunPayload): Promise<void> {
    const state: RunState = {
      jobId: payload.jobId,
      userId: payload.userId,
      errorThreshold: 0,
      processed: 0,
      imported: 0,
      errorCount: 0,
      errors: [],
      tablesCreated: [],
      fieldsCreated: [],
    }

    await this.patchJob(payload.jobId, {
      status: 'running',
      startedAt: new Date(),
      phase: 'resolving',
    })

    try {
      const plan = await this.resolver.resolve(
        t,
        payload.planId,
        payload.userId,
      )

      if (!plan) {
        await this.patchJob(payload.jobId, {
          status: 'failed',
          finishedAt: new Date(),
          phase: 'failed',
          failures: [
            {
              table: t('ext_core.ii_not_informed'),
              sourceId: null,
              field: null,
              message: t('ext_core.ii_plan_gone'),
            },
          ],
          errorCount: 1,
        })
        return
      }

      // An invalid plan does not run halfway: the `issues` become the error log and
      // the job ends as a failure, without having touched the target.
      if (plan.issues.length > 0) {
        await this.patchJob(payload.jobId, {
          status: 'failed',
          finishedAt: new Date(),
          phase: 'failed',
          failures: plan.issues.map((issue) => ({
            table: issue.table,
            sourceId: null,
            field: issue.field,
            message: issue.message,
          })),
          errorCount: plan.issues.length,
        })
        return
      }

      state.errorThreshold = plan.plan.errorThreshold

      const ordered = this.provisioner.sortTopologically(plan.tables)

      await this.patchJob(payload.jobId, {
        total: await this.countTotal(t, ordered, plan),
      })

      for (const table of ordered) {
        await this.runTable(t, table, plan, state)
      }

      await this.flush(state)
      await this.patchJob(payload.jobId, {
        status: 'completed',
        phase: 'completed',
        currentTable: null,
        finishedAt: new Date(),
      })
    } catch (error) {
      logger.error(
        { err: error },
        '[tools > installation-import][apply][error]',
      )

      // The job fact: the driver's write refusal goes in with the sentence the
      // route would answer; the unknown error does not come out raw.
      const message = t(
        JobFailure.of(error)?.failure ?? 'ext_core.ii_unexpected_error',
      )

      state.errors.push({
        table: t('ext_core.ii_not_informed'),
        sourceId: null,
        field: null,
        message,
      })
      state.errorCount += 1

      await this.flush(state)
      await this.patchJob(payload.jobId, {
        status: 'failed',
        phase: 'failed',
        finishedAt: new Date(),
      })
    }
  }
}
