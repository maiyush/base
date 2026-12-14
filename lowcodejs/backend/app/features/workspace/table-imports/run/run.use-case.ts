import {
  left,
  right,
  FIELD_TYPE,
  RELATIONSHIP_ON_DELETE,
  FIELD_NATIVE_LIST,
  FieldPresets,
  ROLE,
  RowValues,
  TABLE_IMPORT_ON_MISSING,
  TABLE_IMPORT_RELATION_MODE,
  TABLE_IMPORT_STEP,
  TABLE_PERMISSION,
} from '@lowcodejs/shared'
import type {
  Either,
  FieldCreatePayload,
  Field,
  Table,
  TableImport,
  TableImportFailure,
  TableImportColumnConfig,
  ValueOf,
  TABLE_STYLE,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { type Locale, I18nText } from '#core/i18n'
import { logger } from '#core/logger'
import { Table as TableEntity } from '#domain/table/table.entity'
import { RelationshipMaterializationUseCase } from '#features/_shared.relationship-materialization.base'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { TableImportRepository } from '#repositories/table-import/table-import.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import ColumnAnalyzerService from '#services/column-analyzer/column-analyzer.service'
import type { ColumnMapping } from '#services/column-mapper/column-mapper.service'
import ColumnMapperService from '#services/column-mapper/column-mapper.service'
import { DateContract } from '#services/date/date.contract'
import type {
  FileImportRunInput,
  FileImportRunResult,
} from '#services/file-import-worker/file-import-worker.contract'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'
import { JobFailure } from '#services/queue-worker/queue-worker.service'
import RelationshipDeletionService from '#services/relationship-deletion/relationship-deletion.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import type { GuardEvalContext } from '#services/row-access-guard/row-access-guard.service'
import RowBulkWriteService from '#services/row-bulk-write/row-bulk-write.service'
import SlugService from '#services/slug/slug.service'
import SpreadsheetReaderService from '#services/spreadsheet-reader/spreadsheet-reader.service'
import { StorageContract } from '#services/storage/storage.contract'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'

type Response = Either<JobFailure, FileImportRunResult>

type RelationTarget = {
  table: Table
  /** The target field against which the cell value was matched. */
  matchField: Field
  /** Normalized cell value -> row id in the target table. */
  valueToId: Map<string, string>
}

type ProvisionInput = {
  readonly name: string
  readonly ownerId: string
  readonly style?: ValueOf<typeof TABLE_STYLE>
  readonly fields: FieldCreatePayload[]
}

/** Every how many rows the progress is emitted. */
const PROGRESS_INTERVAL = 100

/** Cap of rows kept in the error report. */
const FAILURE_LIMIT = 1_000

/**
 * Slugs beyond those of the label candidates the cell value may match.
 * It starts from the list of the `csv-import` resolver (`DISPLAY_CANDIDATE_FIELDS`), but
 * differs: `nome`, the Portuguese label, goes in and `email` goes out; and here the list
 * also chooses the label field of the target table. Unifying would change the
 * matching of both imports.
 */
const DISPLAY_CANDIDATE_SLUGS: ReadonlyArray<string> = [
  'nome',
  'name',
  'title',
  'label',
  'slug',
]

/**
 * Runs one table import from a file: creates the table, the fields, the related
 * tables and the records. The queue job (`FileImportWorkerService`) is plumbing --
 * queue, scope, room, event -- and calls this use-case, handed to it by
 * `bin/server.ts`: the orchestration between table, field, relationship and data
 * collection lives with the use-cases (`domain.md` §7).
 *
 * It answers no request: the failure is a job fact (`JobFailure`, DECISIONS #58),
 * which the worker publishes in the owner language.
 */
@Service()
export default class WorkspaceTableImportRunUseCase extends RelationshipMaterializationUseCase {
  constructor(
    private readonly reader: SpreadsheetReaderService,
    private readonly analyzer: ColumnAnalyzerService,
    private readonly mapper: ColumnMapperService,
    private readonly storage: StorageContract,
    private readonly rowService: RowService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly bulkWrite: RowBulkWriteService,
    private readonly relationshipDeletion: RelationshipDeletionService,
    private readonly tableImports: TableImportRepository,
    private readonly userGroups: UserGroupRepository,
    private readonly i18n: I18nService,
    protected readonly tables: TableRepository,
    protected readonly rows: RowRepository,
    protected readonly slugService: SlugService,
    protected readonly fields: FieldRepository,
    protected readonly permission: PermissionService,
    protected readonly definitions: RelationshipDefinitionRepository,
    protected readonly tableLifecycle: TableLifecycleService,
    protected readonly date: DateContract,
    protected readonly transaction: UnitOfWork,
  ) {
    super()
  }

  async execute(input: FileImportRunInput): Promise<Response> {
    // The tables created in this run, in order. It is what the rollback undoes
    // when the failure happens before the first row goes in.
    const createdTables: string[] = []
    try {
      const document = await this.tableImports.detailOwned({
        id: input.importId,
        owner: input.actorUserId,
      })
      // The actor's own session. The commit already checks the owner and enqueues
      // with the same actor; checking here again is defense in depth, so that a job
      // built by another path does not run someone else's import.
      if (!document) {
        return left(
          new JobFailure('row.job_import_not_found', 'FILE_IMPORT_NOT_FOUND'),
        )
      }

      const rows = await this.loadRows(document)
      if (!rows) {
        return left(
          new JobFailure(
            'row.job_import_file_expired',
            'FILE_IMPORT_FILE_EXPIRED',
          ),
        )
      }

      const included = document.columns.filter((column) => column.included)
      if (included.length === 0) {
        return left(
          new JobFailure('row.job_import_no_fields', 'FILE_IMPORT_NO_FIELDS'),
        )
      }

      const result = await this.importInto({
        document,
        rows,
        included,
        createdTables,
        input,
      })
      if (result.isLeft()) await this.rollback(createdTables)
      return result
    } catch (error) {
      await this.rollback(createdTables)
      const failure = JobFailure.of(error)
      if (failure) return left(failure)
      logger.error({ err: error }, '[workspace/table-imports > run][error]')
      return left(new JobFailure('row.job_import_error', 'FILE_IMPORT_ERROR'))
    }
  }

  private async importInto(context: {
    document: TableImport
    rows: string[][]
    included: TableImportColumnConfig[]
    createdTables: string[]
    input: FileImportRunInput
  }): Promise<Response> {
    const { document, rows, included, createdTables, input } = context
    const t = this.i18n.translator(input.locale)

    // ── Step 1: the table and the simple fields ────────────────
    input.onProgress({
      step: TABLE_IMPORT_STEP.CREATING_TABLE,
      processed: 0,
      total: rows.length,
      errors: 0,
    })

    const simple = included.filter(
      (column) => column.type !== FIELD_TYPE.RELATIONSHIP,
    )

    // Each column slug is resolved **once**, against the natives and
    // against the previous columns. The provisioning disambiguates nothing: two
    // columns whose name normalizes to the same slug ("Nome do Cliente" and
    // "Nome-do-Cliente") created two fields with the same `slug`, and the second
    // overwrote the first in `_schema` and in the map -- silent loss.
    // A column with a native field name ("Criado em") had the same fate.
    const slugByIndex = this.resolveFieldSlugs(simple)

    const provisioned = await this.provisionTable({
      name: document.listName ?? t('row.job_import_new_table'),
      ownerId: input.actorUserId,
      style: document.style ?? undefined,
      fields: simple.map((column) =>
        this.fieldPayloadOf(column, rows, slugByIndex.get(column.index) ?? ''),
      ),
    })
    if (provisioned.isLeft()) return left(provisioned.value)
    createdTables.push(provisioned.value.table._id)

    let table = provisioned.value.table
    const mappings: ColumnMapping[] = []

    for (const column of simple) {
      const field = provisioned.value.fieldsBySlug.get(
        slugByIndex.get(column.index) ?? '',
      )
      if (!field) continue
      mappings.push({
        config: column,
        field,
        valueToId: this.optionIdsOf(column, field),
      })
    }

    // ── Step 2: the related tables ─────────────────────
    const relations = included.filter(
      (column) => column.type === FIELD_TYPE.RELATIONSHIP,
    )

    if (relations.length > 0) {
      input.onProgress({
        step: TABLE_IMPORT_STEP.CREATING_RELATED_TABLES,
        processed: 0,
        total: rows.length,
        errors: 0,
      })
    }

    for (const column of relations) {
      const resolved = await this.resolveTarget(column, rows, input.actorUserId)
      if (resolved.isLeft()) return left(resolved.value)

      // A table created on the spot goes into the rollback; an already existing table, never --
      // it is not ours to delete.
      const isNew = !column.relation?.targetTableId
      if (isNew) createdTables.push(resolved.value.table._id)

      const attached = await this.attachRelationship({
        table,
        column,
        target: resolved.value.table,
        matchField: resolved.value.matchField,
        actorUserId: input.actorUserId,
      })
      if (attached.isLeft()) return left(attached.value)
      table = attached.value.table

      mappings.push({
        config: column,
        field: attached.value.field,
        valueToId: resolved.value.valueToId,
      })
    }

    // ── Step 3: the records ────────────────────────────────
    return right(await this.importRows({ table, rows, mappings, input }))
  }

  /**
   * A new table: the canonical and free slug from the name, the natives and the
   * requested fields, the `_schema`, the document (RESTRICTED preset, owner as
   * `OWNER`) and the compiled store -- without it the first row write finds an
   * empty schema.
   */
  private async provisionTable(
    input: ProvisionInput,
  ): Promise<
    Either<JobFailure, { table: Table; fieldsBySlug: Map<string, Field> }>
  > {
    const base = this.slugService.normalize(input.name)
    const slug = this.slugService.uniqueTableSlug(
      base,
      await this.tables.slugsStartingWith(base),
    )
    if (slug.isLeft()) {
      const reason = I18nText.untranslated(slug.value.message)
      return left(new JobFailure(reason, slug.value.code, { name: reason }))
    }

    const refusal = TableEntity.provisionRefusal({
      slug: slug.value,
      fields: input.fields,
    })
    if (refusal) return left(JobFailure.ofTableProvision(refusal))

    const natives = await this.fields.openMany([...FIELD_NATIVE_LIST])
    const opened = await this.fields.openMany(input.fields)
    const table = await this.tables.open(
      TableEntity.opening({
        name: input.name,
        slug: slug.value,
        ownerId: input.ownerId,
        style: input.style,
        natives,
        fields: opened,
        registeredGroup: await this.userGroups.findActiveIdBySlug(
          ROLE.REGISTERED,
        ),
      }),
    )
    await this.rows.sync(table)

    const fields = [...natives, ...opened]
    const fieldsBySlug = new Map<string, Field>()
    for (const field of fields) fieldsBySlug.set(field.slug, field)
    return right({ table: { ...table, fields }, fieldsBySlug })
  }

  private async importRows(context: {
    table: Table
    rows: string[][]
    mappings: ColumnMapping[]
    input: FileImportRunInput
  }): Promise<FileImportRunResult> {
    const { table, rows, mappings, input } = context

    const failures: TableImportFailure[] = []
    const guardContext = await this.rowAccessGuard.resolveContext(
      input.actorUserId,
    )
    let imported = 0
    // Counts **all** failures. `failures` stops growing at FAILURE_LIMIT
    // because the report does not fit in the document; the count cannot stop
    // along with it, otherwise a file with 5,000 bad rows reports 1,000 and the
    // user thinks 4,000 went in.
    let failed = 0

    const emit = (processed: number): void => {
      input.onProgress({
        step: TABLE_IMPORT_STEP.IMPORTING_RECORDS,
        processed,
        total: rows.length,
        errors: failed,
      })
    }

    emit(0)

    for (let index = 0; index < rows.length; index++) {
      const row = rows[index] ?? []

      try {
        await this.importRow({
          table,
          row,
          mappings,
          guardContext,
          actorUserId: input.actorUserId,
          locale: input.locale,
        })
        imported++
      } catch (error) {
        // A bad row does not abort the batch: it goes into the report and the rest goes on.
        // It is the same policy as `schema-import` -- run everything, report at the
        // end -- and the reason the outcome can be PARTIAL.
        failed++
        // +2: row 1 of the file is the header, and the count the user
        // sees is 1-based. The reason comes out per field when the validation says it: the
        // report came with Field and Value empty and only the sentence appended.
        for (const failure of this.failuresOf(
          error,
          index + 2,
          row,
          mappings,
          input.locale,
        )) {
          if (failures.length >= FAILURE_LIMIT) break
          failures.push(failure)
        }
      }

      const isLast = index === rows.length - 1
      if ((index + 1) % PROGRESS_INTERVAL === 0 || isLast) emit(index + 1)
    }

    return {
      tableId: table._id,
      tableSlug: table.slug,
      imported,
      failed,
      total: rows.length,
      failures,
    }
  }

  private async importRow(context: {
    table: Table
    row: string[]
    mappings: ColumnMapping[]
    guardContext: GuardEvalContext
    actorUserId: string
    locale: Locale
  }): Promise<void> {
    const { table, row, mappings, guardContext, actorUserId, locale } = context

    const payload = this.mapper.mapRow(row, mappings)
    payload['creator'] = actorUserId

    // The single bulk creation path: row guard, sanitization, hidden
    // field, payload shape and the table configured rules. Its refusal comes as a
    // `JobFailure` and becomes a line of the report (`failuresOf`).
    const data = await this.bulkWrite.prepareCreateOrThrow(
      {
        table,
        data: payload,
        actorUserId,
        context: guardContext,
        // The `creator` above belongs to the importer, not to the file: the native door
        // of the validator exists for this path.
        allowNative: ['creator'],
        locale,
      },
      {
        deniedCode: 'FILE_IMPORT_ROW_RESTRICTED',
        invalidCode: 'FILE_IMPORT_ROW_INVALID',
      },
    )

    await this.rowService.create({ table, data })
  }

  /**
   * Creates the RELATIONSHIP field on the main table and makes it born a pivot.
   *
   * It cannot be done with the provisioning: the field points to a table that
   * only exists after step 2, and the materialization (definition + mirror
   * field) needs the source table already written.
   */
  private async attachRelationship(context: {
    table: Table
    column: TableImportColumnConfig
    target: Table
    matchField: Field
    /** Who runs the import; the materialization writes to the target table. */
    actorUserId: string
  }): Promise<Either<JobFailure, { field: Field; table: Table }>> {
    const { table, column, target, matchField } = context

    const usedSlugs = (table.fields ?? []).map((field) => field.slug)
    const slug = this.slugService.unique(column.name, usedSlugs)

    let field = await this.fields.open({
      ...this.baseFieldPayload(column, slug),
      type: FIELD_TYPE.RELATIONSHIP,
      format: null,
      multiple: Boolean(column.delimiter),
      relationship: {
        table: { _id: target._id, slug: target.slug },
        field: { _id: matchField._id, slug: matchField.slug },
        order: 'asc',
        visible: true,
        onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
      },
    })

    const attached = await this.tables.attachField(
      table._id,
      TableEntity.fieldAttachment(table, field),
    )
    if (attached) await this.rows.sync(attached)

    const refreshed = await this.tables.activeDetail(table._id)
    if (!attached || !refreshed) {
      return left(
        new JobFailure(
          'row.job_import_table_reload_failed',
          'FILE_IMPORT_TABLE_RELOAD_FAILED',
        ),
      )
    }

    const materialized = await this.materialize({
      sourceField: field,
      sourceTable: refreshed,
      onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
      // A **multiple** and invisible mirror: N:1, several spreadsheet rows
      // pointing to the same target record (the common case of "Cliente",
      // "Fornecedor"). With a single mirror it was 1:1, and on Postgres that becomes a
      // UNIQUE FK: the second row repeating the target fell into "Ja existe um
      // registro com este valor" (TBL-03). The user adjusts the cardinality
      // later, on the field screen.
      mirrorMultiple: true,
      mirrorVisible: false,
      mirrorLabel: refreshed.name,
      actorUserId: context.actorUserId,
    })

    if (materialized.isLeft()) {
      return left(JobFailure.ofMaterialization(materialized.value))
    }

    const reloadedField = await this.fields.findActiveById(field._id)
    if (reloadedField) field = reloadedField

    const reloadedTable = await this.tables.activeDetail(table._id)

    return right({ field, table: reloadedTable ?? refreshed })
  }

  // ── The target table of a relationship column ───────────────

  /**
   * The target table of a relationship column and the value -> id map. It mirrors
   * the `csv-import` relationship resolver, but the separator is chosen by the user
   * and the missing policy is `CREATE` or `LEAVE_EMPTY`; there a value without a match
   * simply vanishes.
   */
  private async resolveTarget(
    config: TableImportColumnConfig,
    rows: string[][],
    ownerId: string,
  ): Promise<Either<JobFailure, RelationTarget>> {
    const values = this.distinctValues(config, rows)

    if (config.relation?.mode === TABLE_IMPORT_RELATION_MODE.CREATE_NEW) {
      return this.createTarget(config, values, ownerId)
    }

    return this.linkTarget(config, values, ownerId)
  }

  /**
   * The distinct values of the column, in the dominant spelling and indexed by the normalized
   * key. A `Map` and not a `Set` because creation needs the text the
   * user sees, and the link needs the key that matches.
   */
  private distinctValues(
    config: TableImportColumnConfig,
    rows: string[][],
  ): Map<string, string> {
    const options = this.analyzer.collectOptions(rows, config.index, {
      delimiter: config.delimiter,
      normalizeCase: config.normalizeCase,
    })

    const values = new Map<string, string>()
    for (const option of options) {
      const key = this.analyzer.normalizeValue(
        option.value,
        config.normalizeCase,
      )
      if (key) values.set(key, option.value)
    }

    return values
  }

  private async createTarget(
    config: TableImportColumnConfig,
    values: Map<string, string>,
    ownerId: string,
  ): Promise<Either<JobFailure, RelationTarget>> {
    const name = config.relation?.targetTableName?.trim() ?? ''
    const label = name || config.name

    // The same provisioning as the main table: it was here that a copy had lost the
    // slug validation, and a column called "R$" created a table with
    // `slug: ''` -- which breaks every `/tables/:slug` route.
    const provisioned = await this.provisionTable({
      name: label,
      ownerId,
      // The "Nome" field of the table created on the spot: text, required, visible.
      fields: [FieldPresets.nameField()],
    })
    if (provisioned.isLeft()) return left(provisioned.value)
    const { table, fieldsBySlug } = provisioned.value

    const matchField = fieldsBySlug.get('nome')
    if (!matchField) {
      return left(this.unexpected('campo "nome" ausente na tabela criada'))
    }

    const valueToId = new Map<string, string>()
    for (const [key, text] of values) {
      const row = await this.rowService.create({
        table,
        data: { nome: text, creator: ownerId },
      })
      valueToId.set(key, row._id)
    }

    return right({ table, matchField, valueToId })
  }

  private async linkTarget(
    config: TableImportColumnConfig,
    values: Map<string, string>,
    ownerId: string,
  ): Promise<Either<JobFailure, RelationTarget>> {
    const targetId = config.relation?.targetTableId ?? ''

    const onMissing =
      config.relation?.onMissing ?? TABLE_IMPORT_ON_MISSING.CREATE

    // The target table comes by `_id` in the commit body, and the commit route does not
    // have `:slug` -- `TableAccessMiddleware` checks the global
    // `CREATE_TABLE` capability and never looks at this table. Here its rows are read
    // (`findManyByFieldValues`, below) and, with `onMissing: CREATE`, a new row
    // is written. They are two distinct decisions, and the read comes first: closing only
    // the write would leave the value existence oracle standing.
    //
    // Runs in the import job, not in a request: the denial aborts the
    // job, and the worker publishes its `message`/`code` in the error event.
    const readAccess = await this.permission.accessToTableId({
      tableId: targetId,
      requiredPermission: TABLE_PERMISSION.VIEW_ROW,
      userId: ownerId,
      httpMethod: 'POST',
    })
    if (readAccess.isLeft()) {
      return left(JobFailure.ofTableIdDenial(readAccess.value))
    }

    if (onMissing === TABLE_IMPORT_ON_MISSING.CREATE) {
      const writeAccess = await this.permission.accessToTableId({
        tableId: targetId,
        requiredPermission: TABLE_PERMISSION.CREATE_ROW,
        userId: ownerId,
        httpMethod: 'POST',
      })
      if (writeAccess.isLeft()) {
        return left(JobFailure.ofTableIdDenial(writeAccess.value))
      }
    }

    const target = await this.tables.activeDetail(targetId)
    if (!target) {
      return left(
        this.unexpected(
          'tabela alvo '.concat(targetId).concat(' nao encontrada'),
        ),
      )
    }

    const matchField = this.resolveMatchField(
      target,
      config.relation?.matchFieldId ?? null,
    )
    if (!matchField) {
      return left(
        this.unexpected('campo de correspondencia ausente na tabela alvo'),
      )
    }

    // A single batch, not one lookup per value: with a column of 60 distinct
    // values that would be N+1 against the dynamic collection.
    const existing = await this.rowService.findManyByFieldValues(
      target,
      [matchField.slug, ...DISPLAY_CANDIDATE_SLUGS],
      [...values.values()],
    )

    const valueToId = new Map<string, string>()
    for (const row of existing) {
      const display = RowValues.displayValueOf(row, [
        matchField.slug,
        ...DISPLAY_CANDIDATE_SLUGS,
      ])
      if (!display) continue

      const key = this.analyzer.normalizeValue(display, config.normalizeCase)
      // The first match wins: an ambiguous value in the target is its data, not the
      // file's, and picking the second would be no more correct.
      if (key && !valueToId.has(key)) valueToId.set(key, row._id)
    }

    for (const [key, text] of values) {
      if (valueToId.has(key)) continue
      if (onMissing === TABLE_IMPORT_ON_MISSING.LEAVE_EMPTY) continue

      const row = await this.rowService.create({
        table: target,
        data: { [matchField.slug]: text, creator: ownerId },
      })
      valueToId.set(key, row._id)
    }

    return right({ table: target, matchField, valueToId })
  }

  private resolveMatchField(
    target: Table,
    matchFieldId: string | null,
  ): Field | null {
    const fields = target.fields ?? []

    if (matchFieldId) {
      const chosen = fields.find((field) => field._id === matchFieldId)
      if (chosen) return chosen
    }

    // Without an explicit choice, the first label candidate; it is the same criterion
    // the screen uses as default.
    for (const slug of DISPLAY_CANDIDATE_SLUGS) {
      const found = fields.find((field) => field.slug === slug && !field.native)
      if (found) return found
    }

    return fields.find((field) => !field.native) ?? null
  }

  /**
   * A defect, not a fact of the file: it is logged and published as the generic
   * import error, the same the worker gives an unknown error.
   */
  private unexpected(detail: string): JobFailure {
    logger.error(
      { detail },
      '[workspace/table-imports > run][relation-target][error]',
    )
    return new JobFailure('row.job_import_error', 'FILE_IMPORT_ERROR')
  }

  // ── Fields and cells ───────────────────────────────────────

  private baseFieldPayload(
    column: TableImportColumnConfig,
    slug: string,
  ): FieldCreatePayload {
    // No field is born required (the `FieldPresets.create` default): the
    // spreadsheet has empty cells, and a `required` here would fail the row over
    // data the user already accepted to import.
    return FieldPresets.create({
      name: column.name,
      slug,
      type: column.type,
      multiple: column.multiple,
      format: column.format ?? null,
    })
  }

  /**
   * Column index -> field slug, already disambiguated.
   *
   * It starts with the natives because they go into the same table: a column
   * called "Status" or "Criado em" collides with `status`/`createdAt` and the
   * `_schema` would end up with a single path for both.
   */
  private resolveFieldSlugs(
    columns: TableImportColumnConfig[],
  ): Map<number, string> {
    const used = FIELD_NATIVE_LIST.map((field) => field.slug)
    const byIndex = new Map<number, string>()

    for (const column of columns) {
      const slug = this.slugService.unique(column.name, used)
      used.push(slug)
      byIndex.set(column.index, slug)
    }

    return byIndex
  }

  private fieldPayloadOf(
    column: TableImportColumnConfig,
    rows: string[][],
    slug: string,
  ): FieldCreatePayload {
    const payload = this.baseFieldPayload(column, slug)

    if (column.type !== FIELD_TYPE.DROPDOWN) return payload

    // The options come from the config when the user touched them in step 3; without
    // config, they are recollected from the file with the chosen separator.
    let options = column.options
    if (options.length === 0) {
      options = this.analyzer
        .collectOptions(rows, column.index, {
          delimiter: column.delimiter,
          normalizeCase: column.normalizeCase,
        })
        .map((option) => ({ label: option.value, values: [option.value] }))
    }

    return {
      ...payload,
      dropdown: options.map((option) => ({
        id: crypto.randomUUID(),
        label: option.label,
        color: null,
      })),
    }
  }

  /**
   * Cell value -> option id.
   *
   * `values` is plural because step 3 allows merging: "SP" and "Sao Paulo" into one
   * option, and both spellings need to keep resolving to it.
   */
  private optionIdsOf(
    column: TableImportColumnConfig,
    field: Field,
  ): Map<string, string> {
    const map = new Map<string, string>()
    if (column.type !== FIELD_TYPE.DROPDOWN) return map

    const byLabel = new Map<string, string>()
    for (const option of field.dropdown ?? []) {
      byLabel.set(option.label, option.id)
    }

    for (const option of column.options) {
      const id = byLabel.get(option.label)
      if (!id) continue

      for (const value of [option.label, ...option.values]) {
        const key = this.analyzer.normalizeValue(value, column.normalizeCase)
        if (key) map.set(key, id)
      }
    }

    // Without options config, the label is the file value itself.
    if (column.options.length === 0) {
      for (const [label, id] of byLabel) {
        const key = this.analyzer.normalizeValue(label, column.normalizeCase)
        if (key) map.set(key, id)
      }
    }

    return map
  }

  /** The data rows of the file, without the header; `null` once the file expired. */
  private async loadRows(document: TableImport): Promise<string[][] | null> {
    let buffer: Buffer | null = null
    if (document.storage)
      buffer = await this.storage.readBuffer(document.storage)

    if (!buffer) return null

    const read = await this.reader.read({
      buffer,
      extension: document.file.extension,
      sheetId: document.selectedSheetId,
      delimiter: document.delimiter,
    })

    return read.rows.slice(document.headerRowIndex + 1)
  }

  /**
   * Undoes what this run created.
   *
   * It is only called when the failure happens **before** the first row: after
   * that the outcome is PARTIAL, because deleting records that went in correctly
   * would be worse than leaving the table incomplete.
   */
  private async rollback(tableIds: string[]): Promise<void> {
    // Creation order: the main one leaves first, the relationship target
    // after -- `cleanupTable` of the main one still finds both ends of the
    // link.
    for (const tableId of tableIds) {
      try {
        const table = await this.tables.detail(tableId)
        if (!table) continue

        const fieldIds = (table.fields ?? []).map((field) => field._id)

        // The same teardown as `table/delete`: deleting only the document would leave
        // the fields, the links and the dynamic collection orphaned.
        if (fieldIds.length > 0) {
          await this.fields.deleteMany(fieldIds)
        }
        await this.relationshipDeletion.cleanupTable(table._id)
        await this.tableLifecycle.drop(table.slug, String(table._id))
        await this.tables.delete(table._id)
      } catch (error) {
        logger.error(
          { err: error },
          '[workspace/table-imports > run] falha ao desfazer a tabela '.concat(
            tableId,
          ),
        )
      }
    }
  }

  private failuresOf(
    error: unknown,
    line: number,
    row: string[],
    mappings: ColumnMapping[],
    locale: Locale,
  ): TableImportFailure[] {
    const t = this.i18n.translator(locale)
    // The job fact: the write refusal arrives through the row write (link or
    // uniqueness violation thrown by the driver) with the sentence and the `errors`
    // the route would answer; `JobFailure`, from the row preparation.
    const failure = JobFailure.of(error)
    const byField = Object.entries(failure?.errors ?? {}).map(function ([
      slug,
      message,
    ]): [string, string] {
      return [slug, t(message)]
    })
    if (byField.length === 0) {
      // An unknown error (driver, network) does not come out raw in the report.
      const reason = t(failure?.failure ?? 'row.job_unknown_error')
      return [
        {
          row: line,
          column: null,
          value: null,
          reason,
        },
      ]
    }

    return byField.map(([slug, reason]) => {
      const mapping = mappings.find((entry) => entry.field.slug === slug)
      let column: string | null = slug
      let value: string | null = null
      if (mapping) {
        column = mapping.config.name
        value = row[mapping.config.index] ?? null
      }
      return { row: line, column, value, reason }
    })
  }
}
