import {
  FIELD_FORMAT,
  FIELD_TYPE,
  TABLE_PERMISSION,
  TableSchemas,
} from '@lowcodejs/shared'
import type {
  Actor,
  Field,
  Table,
  Merge,
  RowWriteDocument,
  RowWriteValue,
  ValueOf,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId } from 'mongodb'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { GenerateTestDataPayload } from '#extensions/core/tools/generate-test-data/generate-test-data.types'
import { GenerationJobRegistryContract } from '#extensions/core/tools/generate-test-data/generation-job-registry.contract'
import { tableIdDenialException } from '#extensions/core/tools/generate-test-data/test-data/_shared.test-data-refusal'
import TestDataEstimateService from '#extensions/core/tools/generate-test-data/test-data-estimate.service'
import {
  BATCH_SIZE,
  type LooseField,
} from '#extensions/core/tools/generate-test-data/test-data-estimate.service'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'

type MockField = Merge<
  LooseField,
  {
    slug: string
    multiple?: boolean
    name?: string
    dropdown?: Array<{ id: string }>
  }
>

@Service()
export default class GenerateTestDataTestDataGenerateUseCase {
  constructor(
    private readonly rowStores: RowRepository,
    private readonly registry: GenerationJobRegistryContract,
    private readonly estimateService: TestDataEstimateService,
    private readonly tables: TableRepository,
    private readonly permission: PermissionService,
    private readonly i18n: I18nService,
  ) {}

  /**
   * The table the job also fills: the one of the first RELATIONSHIP field. The
   * generation inserts up to 500 rows into it, so it must go through the same
   * write guard as the requested table.
   */
  private async relatedTableOf(table: Table): Promise<Table | null> {
    const slug = this.firstRelationship(table)?.relationship?.table?.slug
    if (!slug) return null

    return await this.tables.activeDetailBySlug(slug)
  }

  /** The first live RELATIONSHIP field of the table's first level. */
  private firstRelationship(table: Table): Field | undefined {
    return (table.fields ?? []).find(
      (field) => field.type === FIELD_TYPE.RELATIONSHIP && !field.trashed,
    )
  }

  async execute(
    payload: GenerateTestDataPayload,
    actor: Actor,
  ): Promise<Either<HTTPException, { jobId: string; message: string }>> {
    const t = this.i18n.translator(actor.locale)
    try {
      // The table comes by `_id` in the body, and the route has no `:slug`: without this
      // guard the tool's capability was enough to insert up to 1 M
      // rows into any table of the environment, including those the actor does not even see.
      const access = await this.permission.accessToTableId({
        tableId: payload.tableId,
        requiredPermission: TABLE_PERMISSION.CREATE_ROW,
        userId: actor.id,
        httpMethod: 'POST',
      })
      if (access.isLeft()) return left(tableIdDenialException(t, access.value))
      const table = access.value

      const related = await this.relatedTableOf(table)
      if (related) {
        const relatedAccess = await this.permission.accessToTableId({
          tableId: related._id,
          requiredPermission: TABLE_PERMISSION.CREATE_ROW,
          userId: actor.id,
          httpMethod: 'POST',
        })
        if (relatedAccess.isLeft())
          return left(tableIdDenialException(t, relatedAccess.value))
      }

      const jobId = new ObjectId().toString()

      await this.registry.setJob(jobId, {
        status: 'pending',
        processed: 0,
        total: payload.quantity,
        error: null,
        owner: actor.id,
        workspace: TenantScope.currentWorkspaceId(),
      })

      // Runs in the background so as not to block the request.
      void this.runGenerationInBackground(
        t,
        jobId,
        payload.tableId,
        payload.quantity,
      )

      return right({
        jobId,
        message: t('ext_core.test_data_generation_started'),
      })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[generate-test-data > execute][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'GENERATE_TEST_DATA_ERROR',
        ),
      )
    }
  }

  /** Nobody waits for this job: the failure stops at the registry, it does not propagate. */
  private async runGenerationInBackground(
    t: Translate,
    jobId: string,
    tableId: string,
    quantity: number,
  ): Promise<void> {
    try {
      await this.runGeneration(t, jobId, tableId, quantity)
    } catch (err) {
      logger.error(
        { err: err },
        `[generate-test-data][job ${jobId}] background error`,
      )
      // The driver's write refusal (uniqueness, link) comes out with the sentence
      // the route would answer, and not the Error's.
      const failure = ErrorTranslation.knownException(t, err) ?? err
      let message = t('ext_core.test_data_error')
      if (failure instanceof Error && failure.message) message = failure.message
      await this.registry.failJob(jobId, message)
    }
  }

  private async runGeneration(
    t: Translate,
    jobId: string,
    tableId: string,
    quantity: number,
  ): Promise<void> {
    await this.registry.updateProgress(jobId, 0, 'processing')

    // The table went to the trash after the request was accepted: the job
    // records the failure, the same way a failure caught below does.
    const table = await this.tables.activeDetail(tableId)
    if (!table) {
      await this.registry.failJob(jobId, t('common.table_not_found'))
      return
    }

    // Physical insert ceiling derived from the byte budget (disk/Mongo) and from the
    // average row size of this table, instead of a fixed number. Above the
    // ceiling, inserts the real possible maximum and simulates the remaining progress up to 100%.
    const rowBytes = this.estimateService.estimateRowSizeBytes(table)
    const realTargetQuantity = this.estimateService.resolveRealTargetQuantity(
      rowBytes,
      quantity,
    )

    // 1. The table of the first RELATIONSHIP field (if any) gets its own
    // records, so the field points to something. The same lookup `execute`
    // used to check CREATE_ROW on it.
    const firstRelFieldSlug = this.firstRelationship(table)?.slug ?? null
    const relatedEntity = await this.relatedTableOf(table)
    let relatedIds: string[] = []

    if (relatedEntity) {
      // Generates 20x fewer items in the related table (min 1, max 500 real).
      const relatedTotalQuantity = Math.max(1, Math.floor(quantity / 20))
      const relatedRealQuantity = Math.min(relatedTotalQuantity, 500)

      // Draft: the `_schema` `required` starts to hold in the store, and the mock
      // does not fill every type (category, reaction, rating, the other
      // relationships) — test data is not a form submission.
      const relatedDraft = TableSchemas.draft(relatedEntity)
      const relatedLists = await this.rowStores.listPaths(relatedDraft)
      const relatedPayloads: RowWriteDocument[] = []

      for (let i = 0; i < relatedRealQuantity; i++) {
        relatedPayloads.push(
          this.generateMockRow(relatedEntity, null, [], (slug) =>
            relatedLists.has(slug),
          ),
        )
      }

      relatedIds = await this.rowStores.insertManyRaw(
        relatedDraft,
        relatedPayloads,
      )
    }

    // 2. Generates the target table's records in batches (draft: see above).
    const draft = TableSchemas.draft(table)
    const lists = await this.rowStores.listPaths(draft)
    let processed = 0

    while (processed < realTargetQuantity) {
      const currentBatchSize = Math.min(
        BATCH_SIZE,
        realTargetQuantity - processed,
      )
      const batchPayloads: RowWriteDocument[] = []

      for (let i = 0; i < currentBatchSize; i++) {
        batchPayloads.push(
          this.generateMockRow(table, firstRelFieldSlug, relatedIds, (slug) =>
            lists.has(slug),
          ),
        )
      }

      await this.rowStores.insertManyRaw(draft, batchPayloads)

      processed += currentBatchSize

      const progressScaled = Math.round(
        (processed / realTargetQuantity) * quantity,
      )
      await this.registry.updateProgress(
        jobId,
        Math.min(progressScaled, quantity - 1),
        'processing',
      )

      // Yields the event loop (without a fixed delay) so the status polling answers.
      // A 50ms setTimeout per batch would add up to ~50s just sleeping over 1M rows.
      await new Promise((resolve) => setImmediate(resolve))
    }

    // 3. Simulates the remaining progress when the requested quantity exceeds the physical ceiling.
    if (quantity > realTargetQuantity) {
      let currentProgress = realTargetQuantity
      const steps = 10
      const increment = Math.floor((quantity - realTargetQuantity) / steps)

      for (let s = 0; s < steps; s++) {
        currentProgress += increment
        await this.registry.updateProgress(
          jobId,
          Math.min(currentProgress, quantity - 1),
          'processing',
        )
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
    }

    await this.registry.completeJob(jobId)
  }

  private generateMockRow(
    table: { fields?: MockField[] },
    firstRelFieldSlug: string | null,
    relatedIds: string[],
    isList: (slug: string) => boolean,
  ): RowWriteDocument {
    const data: RowWriteDocument = {}

    const newObjectIdList = (): Array<string> => [new ObjectId().toString()]

    /**
     * Mock per field type. `null` = does not enter the payload (it was the
     * switch's `default: break`).
     *
     * TOTAL map over `FIELD_TYPE`, paired with the estimate's `BYTES_BY_FIELD_TYPE`:
     * a new type does not compile without deciding whether it generates a mock, instead of
     * silently vanishing from the test data.
     */
    const MOCK_BY_TYPE = {
      [FIELD_TYPE.TEXT_SHORT]: (f: MockField, randomVal: number) => {
        const MOCK_BY_FORMAT: Partial<
          Record<ValueOf<typeof FIELD_FORMAT>, string>
        > = {
          [FIELD_FORMAT.EMAIL]: `teste_${randomVal}@exemplo.com`,
          [FIELD_FORMAT.URL]: `https://exemplo.com/teste_${randomVal}`,
          [FIELD_FORMAT.INTEGER]: `${randomVal}`,
          [FIELD_FORMAT.DECIMAL]: `${randomVal}.50`,
          // Stored with digits only (6.106); the mask belongs to the screen.
          [FIELD_FORMAT.PHONE]: `11999999999`,
          [FIELD_FORMAT.CNPJ]: `11222333000181`,
          [FIELD_FORMAT.CPF]: `52998224725`,
        }
        const fallback = `${f.name ?? 'Campo'} Mock ${randomVal}`
        if (!f.format) return fallback
        return MOCK_BY_FORMAT[f.format] ?? fallback
      },

      [FIELD_TYPE.TEXT_LONG]: (f: MockField, randomVal: number) => {
        // The rich field keeps **markdown**, not HTML: generating `<p>` here seeded
        // the database with the format the editor stopped writing.
        if (f.format === FIELD_FORMAT.RICH_TEXT) {
          return `Parágrafo **longo** gerado para testes do campo ${f.name ?? ''} (valor ${randomVal}).`
        }
        return `Lorem ipsum dolor sit amet, consectetur adipiscing elit. Campo ${f.name ?? ''} com valor mockado ${randomVal}.`
      },

      [FIELD_TYPE.DATE]: () => new Date().toISOString(),

      [FIELD_TYPE.DROPDOWN]: (f: MockField, randomVal: number) => {
        const options = f.dropdown ?? []
        const option = options[Math.floor(Math.random() * options.length)]
        if (option) return [option.id]
        return [`opcao_${randomVal}`]
      },

      // Only the first relationship gets a real target; the others
      // stay empty. A drawn id pointed to a record that does not exist — in
      // Postgres the foreign key refuses and the whole batch falls. The shape
      // follows the compiled `_schema`, not the field's `multiple`: only OWNS_FK is
      // a single id (column with FK); REVERSE, PIVOT and the legacy field without
      // `mirror` are lists — a scalar in a list path was stored crooked.
      [FIELD_TYPE.RELATIONSHIP]: (f: MockField) => {
        const list = isList(f.slug)
        const id = relatedIds[Math.floor(Math.random() * relatedIds.length)]
        if (f.slug !== firstRelFieldSlug || id === undefined) {
          if (list) return []
          return null
        }
        if (list) return [id]
        return id
      },

      [FIELD_TYPE.USER]: newObjectIdList,
      [FIELD_TYPE.USER_GROUP]: newObjectIdList,
      [FIELD_TYPE.FILE]: newObjectIdList,

      [FIELD_TYPE.FIELD_GROUP]: () => [],

      // No mock: they do not enter the generated payload.
      [FIELD_TYPE.CATEGORY]: null,
      [FIELD_TYPE.REACTION]: null,
      [FIELD_TYPE.EVALUATION]: null,
      [FIELD_TYPE.HTML_CONTENT]: null,

      // NATIVE: the loop skips `f.native` before consulting the table.
      [FIELD_TYPE.CREATOR]: null,
      [FIELD_TYPE.IDENTIFIER]: null,
      [FIELD_TYPE.CREATED_AT]: null,
      [FIELD_TYPE.UPDATED_AT]: null,
      [FIELD_TYPE.UPDATER]: null,
      [FIELD_TYPE.TRASHED_AT]: null,
      [FIELD_TYPE.STATUS]: null,
    } as const satisfies Record<
      ValueOf<typeof FIELD_TYPE>,
      ((f: MockField, randomVal: number) => RowWriteValue) | null
    >

    for (const f of table.fields ?? []) {
      if (f.native) continue

      if (!f.type) continue
      const mock = MOCK_BY_TYPE[f.type]
      if (!mock) continue

      data[f.slug] = mock(f, Math.floor(Math.random() * 100000))
    }

    return data
  }
}
