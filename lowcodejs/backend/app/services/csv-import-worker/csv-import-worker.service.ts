import { Readable } from 'node:stream'

import { FIELD_TYPE } from '@lowcodejs/shared'
import type { Field, RowPayload } from '@lowcodejs/shared'
import { Worker, type Job } from 'bullmq'
import csv from 'csv-parser'
import { Service } from 'fastify-decorators'
import type { Namespace } from 'socket.io'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { TableRepository } from '#repositories/table/table.repository'
import {
  CSV_IMPORT_JOB,
  CSV_IMPORT_QUEUE_NAME,
  CsvImportJobProcessValidator,
  type CsvImportJobPayload,
} from '#services/csv-import-queue/csv-import-queue.contract'
import {
  CSV_IMPORT_ERRORS_LIMIT,
  type CsvImportCompletedEvent,
  type CsvImportRowError,
  type CsvImportProgressEvent,
  type CsvImportSocketInit,
} from '#services/csv-import-socket/csv-import-socket.contract'
import { CsvImportSocketContract } from '#services/csv-import-socket/csv-import-socket.contract'
import ReferenceResolverService from '#services/csv-import-worker/internal/reference-resolver/reference-resolver.service'
import RelationshipResolverService from '#services/csv-import-worker/internal/relationship-resolver/relationship-resolver.service'
import FieldService from '#services/field/field.service'
import {
  JOB_ROOM_EVENT,
  type JobErrorEvent,
} from '#services/job-room-namespace/job-room-namespace.service'
import { QueueWorkerBase } from '#services/queue-worker/queue-worker.service'
import { RedisContract } from '#services/redis/redis.contract'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowBulkWriteService from '#services/row-bulk-write/row-bulk-write.service'

import { CsvImportWorkerContract } from './csv-import-worker.contract'

export const IMPORT_CSV_LIMIT = 10_000

const PROGRESS_INTERVAL = 100

// Types the import does not know how to write yet: the column leaves the file and the
// result warns (`ignoredColumns`), instead of silently vanishing. USER and
// USER_GROUP come in through the `ReferenceResolver`.
const NOT_IMPORTABLE_TYPES: ReadonlySet<string> = new Set([
  FIELD_TYPE.FILE,
  FIELD_TYPE.FIELD_GROUP,
])

/** The job with the payload already checked by the queue validator. */
type CheckedJob = Pick<Job<CsvImportJobPayload>, 'id' | 'data'>

/** What only exists after the socket starts: built per job. */
type WorkerDeps = {
  readonly namespace: Namespace
  readonly storeResult: CsvImportSocketInit['storeResult']
}

/**
 * Consumes the `csv-import` queue: parses the CSV, validates each row, creates the rows
 * and emits progress on the `/csv-import` namespace. `attempts: 1`, because a CSV error
 * does not reprocess by itself.
 */
@Service()
export default class CsvImportWorkerService
  extends QueueWorkerBase<unknown>
  implements CsvImportWorkerContract
{
  constructor(
    private readonly tables: TableRepository,
    private readonly rowService: RowService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly bulkWrite: RowBulkWriteService,
    private readonly field: FieldService,
    private readonly relationshipResolver: RelationshipResolverService,
    private readonly referenceResolver: ReferenceResolverService,
    private readonly socket: CsvImportSocketContract,
    private readonly redis: RedisContract,
  ) {
    super()
  }

  /**
   * Reads the rows up to one beyond the limit, and stops. The caller only needs to know
   * whether it passed: parsing and keeping the whole file to refuse afterwards was
   * paying for all the memory for a yes-or-no answer.
   */
  private parseCsv(csvContent: string): Promise<Array<Record<string, string>>> {
    return new Promise((resolve, reject) => {
      const results: Array<Record<string, string>> = []
      const source = Readable.from(csvContent)
      const parser = source.pipe(csv())

      parser
        .on('data', (row: Record<string, string>) => {
          results.push(row)
          if (results.length <= IMPORT_CSV_LIMIT) return
          source.destroy()
          parser.destroy()
          resolve(results)
        })
        .on('end', () => {
          resolve(results)
        })
        .on('error', (err: Error) => {
          reject(err)
        })
    })
  }

  private buildFieldMap(
    headers: string[],
    fields: Field[],
  ): Map<string, Field> {
    const map = new Map<string, Field>()

    for (const header of headers) {
      let matched: Field | undefined

      for (const field of fields) {
        if (field.native) continue
        if (field.slug === header) {
          matched = field
          break
        }
      }

      if (!matched) {
        for (const field of fields) {
          if (field.native) continue
          if (field.name.toLowerCase() === header.toLowerCase()) {
            matched = field
            break
          }
        }
      }

      if (matched) {
        map.set(header, matched)
      }
    }

    return map
  }

  private async processImportJob(
    job: CheckedJob,
    deps: WorkerDeps,
  ): Promise<void> {
    const { slug, actorUserId, csvContent } = job.data
    const t = this.i18n.translator(job.data.locale)
    const jobId = job.id ?? ''
    const room = TenantScope.jobRoom(job.data.workspace?._id, jobId)

    const table = await this.tables.activeDetailBySlug(slug)

    if (!table) {
      const errorEvt: JobErrorEvent = {
        job_id: jobId,
        message: t('common.table_not_found'),
        cause: 'TABLE_NOT_FOUND',
      }
      deps.storeResult(jobId, { kind: 'error', event: errorEvt })
      deps.namespace.to(room).emit(JOB_ROOM_EVENT.ERROR, errorEvt)
      return
    }

    const rows = await this.parseCsv(csvContent)

    if (rows.length > IMPORT_CSV_LIMIT) {
      const errorEvt: JobErrorEvent = {
        job_id: jobId,
        message: t({
          key: 'row.job_csv_too_many_lines',
          params: { max: IMPORT_CSV_LIMIT },
        }),
        cause: 'IMPORT_LIMIT_EXCEEDED',
      }
      deps.storeResult(jobId, { kind: 'error', event: errorEvt })
      deps.namespace.to(room).emit(JOB_ROOM_EVENT.ERROR, errorEvt)
      return
    }

    const firstRow = rows[0]
    const headers: string[] = []
    if (firstRow) {
      headers.push(...Object.keys(firstRow))
    }
    const fieldMap = this.buildFieldMap(headers, table.fields)

    const resolvers = await this.relationshipResolver.build(rows, fieldMap)
    const references = await this.referenceResolver.build(rows, fieldMap)

    const ignoredColumns: string[] = []
    for (const [col, field] of fieldMap) {
      if (NOT_IMPORTABLE_TYPES.has(field.type)) ignoredColumns.push(col)
    }

    let imported = 0
    let skipped = 0
    const errors: CsvImportRowError[] = []
    const columnOf = new Map<string, string>()
    for (const [col, field] of fieldMap) columnOf.set(field.slug, col)
    const total = rows.length
    const guardContext = await this.rowAccessGuard.resolveContext(actorUserId)

    for (const [i, row] of rows.entries()) {
      const payload: RowPayload = {}
      // Row 1 is the header: the first data row is 2.
      const line = i + 2
      const referenceErrors: CsvImportRowError[] = []

      for (const [col, field] of fieldMap) {
        const raw = row[col] ?? ''

        // USER/USER_GROUP: the user e-mail or name, the group name or slug
        // (what the export writes). A value that does not match is a row error.
        const reference = references.get(col)
        if (reference) {
          if (raw.trim() === '') continue
          const resolution = reference(raw)
          if (resolution.problems.length > 0) {
            referenceErrors.push({
              line,
              field: field.name,
              value: raw,
              message: resolution.problems
                .map((problem) => t(problem))
                .join('; '),
            })
            continue
          }
          if (!field.multiple && resolution.ids.length > 1) {
            referenceErrors.push({
              line,
              field: field.name,
              value: raw,
              message: t('row.job_single_value'),
            })
            continue
          }
          payload[field.slug] = resolution.ids
          continue
        }

        // A record that does not match refuses the row: before, it went in without the link.
        const resolver = resolvers.get(col)
        if (resolver && raw.trim() !== '') {
          const { missing } = resolver(raw)
          if (missing.length > 0) {
            referenceErrors.push({
              line,
              field: field.name,
              value: raw,
              message: t({
                key: 'row.job_rows_not_found',
                params: { value: missing.join(', ') },
              }),
            })
            continue
          }
        }

        const value = this.field.coerce(raw, field, resolver, job.data.timeZone)
        // `undefined` is "non-importable column or empty cell": it does not go into the
        // payload, so the field is not even touched.
        if (value !== undefined) payload[field.slug] = value
      }

      if (referenceErrors.length > 0) {
        skipped++
        for (const error of referenceErrors) this.pushError(errors, error)
        this.emitProgress(deps, room, jobId, i, total)
        continue
      }

      // Whoever imported creates **and** is the last to modify: without `updater` the
      // imported record was left without "Modificado por".
      payload['creator'] = actorUserId
      payload['updater'] = actorUserId

      // The single bulk creation path: row guard, sanitization,
      // hidden field, payload shape and the table configured rules --
      // in the same order as `row/rows/create`. Before this the import only did the
      // shape and the sanitization: a guard that denied writing and the `IS_UNIQUE` rule
      // applied on screen and did not apply in the CSV.
      const prepared = await this.bulkWrite.prepareCreate({
        table,
        data: payload,
        actorUserId,
        context: guardContext,
        // `creator`/`updater` above belong to whoever fired the import, not to the CSV.
        allowNative: ['creator', 'updater'],
        locale: job.data.locale,
      })

      if (!prepared.ok) {
        skipped++

        if (prepared.kind === 'denied') {
          this.pushError(errors, {
            line,
            field: '',
            value: '',
            message: prepared.message,
          })
        }
        if (prepared.kind === 'invalid') {
          for (const [slug, message] of Object.entries(prepared.errors)) {
            const col = columnOf.get(slug)
            let fieldName = slug
            const known = table.fields.find((field) => field.slug === slug)
            if (known) fieldName = known.name
            let value = ''
            if (col) value = row[col] ?? ''
            this.pushError(errors, { line, field: fieldName, value, message })
          }
        }

        this.emitProgress(deps, room, jobId, i, total)
        continue
      }

      await this.rowService.create({ table, data: prepared.data })

      imported++

      this.emitProgress(deps, room, jobId, i, total)
    }

    const completedEvt: CsvImportCompletedEvent = {
      job_id: jobId,
      imported,
      skipped,
      total,
      errors,
      ignoredColumns,
    }
    deps.storeResult(jobId, { kind: 'completed', event: completedEvt })
    deps.namespace.to(room).emit(JOB_ROOM_EVENT.COMPLETED, completedEvt)
  }

  protected createWorker(): Worker<unknown> {
    const worker = new Worker<unknown>(
      CSV_IMPORT_QUEUE_NAME,
      async (job: Job<unknown>): Promise<void> => {
        if (job.name === CSV_IMPORT_JOB.IMPORT) {
          const checked: CheckedJob = {
            id: job.id,
            data: this.payloadOf(CsvImportJobProcessValidator, job),
          }
          // The job carries the plan: the rows go into the right database and the
          // progress goes to its room. Without an environment the import belongs to the
          // **installation**.
          try {
            await TenantScope.runInPlane(checked.data.workspace, () =>
              this.processImportJob(checked, this.deps()),
            )
          } catch (error) {
            // An exception in the middle of the job (e.g. the store refusing a row) killed
            // the job silently: the screen waited for `completed` and stayed on
            // "Importando..." forever. The outcome comes out as an error.
            this.notifyFailure(checked, error)
            throw error
          }
          return
        }
        logger.warn(`[CsvImportWorker] Job desconhecido: ${job.name}`)
      },
      {
        connection: this.redis.createQueueConnection(),
        prefix: this.redis.queuePrefix(),
        concurrency: 3,
      },
    )

    this.logLifecycle(worker, 'CsvImportWorker')

    return worker
  }

  /** Progress every `PROGRESS_INTERVAL` rows and on the last one. */
  private emitProgress(
    deps: WorkerDeps,
    room: string,
    jobId: string,
    index: number,
    total: number,
  ): void {
    const isLast = index === total - 1
    const isInterval = (index + 1) % PROGRESS_INTERVAL === 0
    if (!isInterval && !isLast) return

    const progressEvt: CsvImportProgressEvent = {
      job_id: jobId,
      processed: index + 1,
      total,
    }
    deps.namespace.to(room).emit(JOB_ROOM_EVENT.PROGRESS, progressEvt)
  }

  private pushError(
    errors: CsvImportRowError[],
    error: CsvImportRowError,
  ): void {
    if (errors.length >= CSV_IMPORT_ERRORS_LIMIT) return
    errors.push(error)
  }

  private notifyFailure(job: CheckedJob, error: unknown): void {
    const namespace = this.socket.namespace()
    if (!namespace) return
    const jobId = job.id ?? ''
    const errorEvt: JobErrorEvent = {
      job_id: jobId,
      message:
        this.errorMessage(job.data.locale, error, 'row.job_csv_import_error') ||
        this.i18n.t(job.data.locale, 'row.job_csv_import_error'),
      cause: 'IMPORT_FAILED',
    }
    this.socket.storeResult(jobId, { kind: 'error', event: errorEvt })
    namespace
      .to(TenantScope.jobRoom(job.data.workspace?._id, jobId))
      .emit(JOB_ROOM_EVENT.ERROR, errorEvt)
  }

  /**
   * The namespace only exists after the socket starts (`bin/server.ts`); that is why
   * the deps are built per call, not in the constructor.
   */
  private deps(): WorkerDeps {
    return {
      namespace: this.requireNamespace(
        this.socket,
        '[CsvImportWorker] namespace /csv-import',
      ),
      storeResult: (jobId, result) => this.socket.storeResult(jobId, result),
    }
  }
}
