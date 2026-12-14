import {
  TABLE_PERMISSION,
  UserRoles,
  TableOwnership,
  TableSlug,
  RowValues,
} from '@lowcodejs/shared'
import type {
  Field,
  GroupConfiguration,
  Table,
  Merge,
  RowWriteDocument,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { left, right } from '#core/either'
import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import ImportMenuService from '#extensions/core/tools/tables-import-export/import-menu.service'
import ImportPackageInspectorService from '#extensions/core/tools/tables-import-export/import-package-inspector.service'
import ImportPackageReaderService from '#extensions/core/tools/tables-import-export/import-package-reader.service'
import ImportRelationshipsService from '#extensions/core/tools/tables-import-export/import-relationships.service'
import ImportTableSkeletonService from '#extensions/core/tools/tables-import-export/import-table-skeleton.service'
import {
  TABLE_IMPORT_EVENT,
  type TableImportPhase,
} from '#extensions/core/tools/tables-import-export/import-table-socket.contract'
import { ImportTableSocketContract } from '#extensions/core/tools/tables-import-export/import-table-socket.contract'
import type {
  ImportedTableSummary,
  ImportTableResponse,
  ImportTableUseCasePayload,
  NormalizedPackage,
  PackagedStructure,
} from '#extensions/core/tools/tables-import-export/import-table.types'
import { accessDenialException } from '#extensions/core/tools/tables-import-export/tables/_shared.table-refusal'
import { RelationshipMaterializationUseCase } from '#features/_shared.relationship-materialization.base'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { UserRepository } from '#repositories/user/user.repository'
import { DateContract } from '#services/date/date.contract'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import SlugService from '#services/slug/slug.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'
import TablePurgeService from '#services/table-purge/table-purge.service'

/** Counters of phases C/D, mutated by `insertRows`. */
type RowProgress = {
  total: number
  processed: number
  failed: number
  imported: number
  emitStep: number
}

@Service()
export default class TablesImportExportTableImportUseCase extends RelationshipMaterializationUseCase {
  constructor(
    protected readonly rows: RowRepository,
    private readonly importSocket: ImportTableSocketContract,
    private readonly importMenu: ImportMenuService,
    private readonly inspector: ImportPackageInspectorService,
    private readonly relationships: ImportRelationshipsService,
    protected readonly permission: PermissionService,
    private readonly users: UserRepository,
    protected readonly tables: TableRepository,
    private readonly rowGuard: RowAccessGuardService,
    private readonly fieldVisibility: FieldVisibilityService,
    protected readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
    private readonly packageReader: ImportPackageReaderService,
    private readonly tableSkeleton: ImportTableSkeletonService,
    protected readonly slugService: SlugService,
    protected readonly fields: FieldRepository,
    protected readonly definitions: RelationshipDefinitionRepository,
    protected readonly tableLifecycle: TableLifecycleService,
    protected readonly date: DateContract,
    private readonly tablePurge: TablePurgeService,
  ) {
    super()
  }

  /**
   * Undoes an import that failed after creating tables. Best effort: a failure
   * here is logged, and the answer stays the one of the original failure.
   */
  private async undoImport(
    created: ReadonlyArray<Pick<Table, '_id' | 'slug' | 'fields'>>,
  ): Promise<void> {
    for (const table of created) {
      try {
        await this.tablePurge.purge(table)
      } catch (error) {
        logger.error(
          { err: error, tableSlug: table.slug },
          '[tools > import-table][undo] incompleto',
        )
      }
    }
  }

  /**
   * The package shape validation, without storing anything: platform, slugs and what
   * the inspector checks. It is what `workspace/import` asks **before**
   * provisioning the environment — an invalid package after the provision left
   * an empty environment with the slug burned forever.
   *
   * The target is the environment yet to be born, without any table: a data-only
   * package never finds where to store, and what `execute` would refuse later
   * (`STRUCTURE_REQUIRED`, `DUPLICATE_TABLE_SLUGS`) comes out of here.
   */
  inspect(t: Translate, fileContent: unknown): HTTPException | null {
    const content = this.packageReader.toRecord(fileContent)
    const header = this.packageReader.toRecord(content.header)
    if (header.platform !== 'lowcodejs')
      return HTTPException.BadRequest(
        t('ext_core.invalid_platform'),
        'INVALID_PLATFORM',
      )
    const read = this.packageReader.normalizePackage(content)
    if (read.isLeft()) return this.invalidStructure(t, read.value.errors)
    const pkg = read.value
    const isDataOnly =
      pkg.tables.length > 0 && pkg.tables.every((t) => !t.structure)
    if (isDataOnly) {
      const slugs = pkg.tables.flatMap((t) => {
        if (!t.tableSlug) return []
        return [t.tableSlug]
      })
      if (slugs.length === 0)
        return HTTPException.BadRequest(
          t('ext_core.data_table_identity_missing'),
          'DATA_TABLE_IDENTITY_MISSING',
        )
      return HTTPException.BadRequest(
        t('ext_core.import_tables_not_found'),
        'IMPORT_TABLES_NOT_FOUND',
        { tables: slugs.join(',') },
      )
    }
    const structure = this.structureError(t, pkg)
    if (structure) return structure

    // Nothing renames here: the packaged slug is the one that will be used.
    for (const table of pkg.tables) {
      if (!table.structure) continue
      const invalid = this.tableSlugError(t, table.structure.slug)
      if (invalid) return invalid
    }

    const seen = new Set<string>()
    const duplicated: string[] = []
    for (const table of pkg.tables) {
      if (!table.structure) continue
      if (seen.has(table.structure.slug)) duplicated.push(table.structure.slug)
      seen.add(table.structure.slug)
    }
    if (duplicated.length > 0)
      return HTTPException.BadRequest(
        t('ext_core.duplicate_table_slugs'),
        'DUPLICATE_TABLE_SLUGS',
        { tables: duplicated.join(',') },
      )

    return null
  }

  /**
   * The structure checks `inspect` and `execute` do in the same
   * order, after the package shape (`normalizePackage`): legacy slugs
   * normalized (mutates `pkg`), field metadata by the inspector and at least one
   * table with structure.
   */
  private structureError(
    t: Translate,
    pkg: NormalizedPackage,
  ): HTTPException | null {
    this.packageReader.normalizeStructureSlugs(pkg)
    const invalid = this.inspector.validate(t, pkg)
    if (invalid) return invalid

    const [first] = pkg.tables
    if (!first?.structure)
      return HTTPException.BadRequest(
        t('ext_core.structure_required'),
        'STRUCTURE_REQUIRED',
      )

    return null
  }

  async execute(
    payload: ImportTableUseCasePayload,
  ): Promise<ImportTableResponse> {
    const t = this.i18n.translator(payload.actor.locale)
    // The tables this import created, for the undo.
    const created: Array<Pick<Table, '_id' | 'slug' | 'fields'>> = []
    try {
      if (!payload.actor.id) {
        return left(
          HTTPException.BadRequest(
            t('ext_core.owner_id_required'),
            'OWNER_ID_REQUIRED',
          ),
        )
      }

      const content = this.packageReader.toRecord(payload.fileContent)
      const header = this.packageReader.toRecord(content.header)

      if (header.platform !== 'lowcodejs') {
        return left(
          HTTPException.BadRequest(
            t('ext_core.invalid_platform'),
            'INVALID_PLATFORM',
          ),
        )
      }

      const read = this.packageReader.normalizePackage(content)
      if (read.isLeft())
        return left(this.invalidStructure(t, read.value.errors))
      const pkg = read.value

      // "Data only" import: the package brings no structure, only rows
      // + the identity (tableSlug) of each table. The tables must already
      // exist at the target: we match by slug and insert the rows.
      const isDataOnly =
        pkg.tables.length > 0 && pkg.tables.every((t) => !t.structure)
      if (isDataOnly) {
        // The package ceilings (tables, rows) hold here too: the detour
        // left before the inspection, and "data only" had no ceiling at all.
        const invalid = this.inspector.validate(t, pkg)
        if (invalid) return left(invalid)
        return this.importDataOnly(t, pkg, payload)
      }

      // From here on the import creates tables, and `POST /tables` requires
      // `CREATE_TABLE`. It stays here, and not on the route, because "data only"
      // above only inserts rows and already checks `CREATE_ROW` on each table.
      const denied = await this.assertCanCreateTable(t, payload.actor.id)
      if (denied) return left(denied)

      // Normalizes invalid legacy slugs (e.g.: "arquivo(s)" created before the
      // strict validation) BEFORE validating; consistently rewrites
      // the fields, groups and ALL references (relationships, fieldOrder,
      // layoutFields and the row keys). Without it, importing a package coming
      // from an old instance fails with INVALID_FIELD_SLUG.
      const structure = this.structureError(t, pkg)
      if (structure) return left(structure)

      // A menu the actor is not going to create cannot block the import: without
      // MANAGE_MENU the menus leave the package before conflict detection.
      if (
        pkg.menus.length > 0 &&
        !(await this.importMenu.canImport(payload.actor.id))
      ) {
        pkg.menus = []
      }

      const renames = this.inspector.computeRenames(payload, pkg)
      const menuRenames = this.inspector.computeMenuRenames(payload, pkg)

      // The slug becomes the physical table (Postgres) or collection name, so
      // it takes the rules of `POST /tables`. Checked after the rename: a
      // legacy slug imports when the operator renames the table.
      for (const table of pkg.tables) {
        if (!table.structure) continue
        const original = table.structure.slug
        const invalid = this.tableSlugError(
          t,
          renames.get(original)?.slug ?? original,
        )
        if (invalid) return left(invalid)
      }

      const conflict = await this.inspector.detectConflicts(
        t,
        pkg,
        renames,
        menuRenames,
      )
      if (conflict) return left(conflict)

      // Total rows to insert (across all the package's tables), the base of the
      // progress feed percentage. Global counters follow the
      // C/D phases.
      const totalRows = pkg.tables.reduce(
        (acc, t) => acc + (t.data?.rows?.length ?? 0),
        0,
      )

      const tableSlugToInfo = new Map<
        string,
        {
          originalSlug: string
          newSlug: string
          newName: string
          tableId?: string
          fieldSlugToId?: Map<string, string>
          fieldsIds?: string[]
          allFields?: Field[]
          groups?: GroupConfiguration[]
          structure: PackagedStructure
        }
      >()

      for (const t of pkg.tables) {
        if (!t.structure) continue
        const originalSlug = t.structure.slug
        const rename = renames.get(originalSlug)
        let newSlug = originalSlug
        let newName = t.structure.name
        if (rename) {
          newSlug = rename.slug
          newName = rename.name
        }
        tableSlugToInfo.set(originalSlug, {
          originalSlug,
          newSlug,
          newName,
          structure: t.structure,
        })
      }

      // Mongo runs without a transaction (DECISIONS #69): whatever fails halfway
      // is undone by hand (`backend-fastify.md` §4). The tables this import
      // created are purged (fields, relationships, rows collection and
      // document), so the "Nenhuma alteracao foi concluida" warning stays true.
      const result = await this.transaction.run(
        async (): Promise<ImportTableResponse> => {
          // Inside the callback: the transaction repeats it whole on a
          // transient error (the rows collection created outside it, for example), and
          // the previous attempt's counter would add the rows twice.
          const progress = this.newProgress(totalRows)
          // Phase A: create tables (relationship pointing to packages resolved later)
          for (const info of tableSlugToInfo.values()) {
            this.emitProgress(
              payload,
              'structure',
              progress.processed,
              progress.total,
              info.newName,
              progress.failed,
            )
            const built = await this.tableSkeleton.createTableSkeleton({
              structure: info.structure,
              newName: info.newName,
              newSlug: info.newSlug,
              actorUserId: payload.actor.id,
              packageSlugs: new Set(tableSlugToInfo.keys()),
            })
            info.tableId = built.tableId
            created.push({
              _id: built.tableId,
              slug: info.newSlug,
              fields: built.allFields,
            })
            info.fieldSlugToId = built.fieldSlugToId
            info.fieldsIds = built.fieldsIds
            info.allFields = built.allFields
            info.groups = built.groups
          }

          // Phase B: resolve relationships within the package (rewrite to new ids/slugs)
          for (const info of tableSlugToInfo.values()) {
            await this.relationships.resolvePackageRelationships(
              info,
              tableSlugToInfo,
            )
          }
          const bound = await this.relationships.bindPackageRelationships(
            [...tableSlugToInfo.values()],
            payload.actor.id,
            (params) => this.bindDefinition(params),
          )
          // Both ends are tables the actor has just created: the refusal
          // is not a usage path, and undoes the import like any failure.
          if (bound.isLeft()) {
            logger.error(
              { refusal: bound.value },
              '[tools > import-table][relationship-bind]',
            )
            return left(
              HTTPException.InternalServerError(
                t('common.server_error'),
                'IMPORT_TABLE_ERROR',
              ),
            )
          }

          // Phase C: insert rows (without relationship fields) + collect id map.
          // The rowIdMap is keyed by the NEW slug because, after Phase B, the
          // RELATIONSHIP fields already point to the renamed slug of the target table, that is how
          // `remapRelationshipValue` (Phase D) queries the map.
          const rowIdMap = new Map<string, Map<string, string>>() // newSlug -> originalRowId -> newRowId
          const fullTables = new Map<string, Table>()

          for (const info of tableSlugToInfo.values()) {
            if (!info.tableId) continue
            const full = await this.tables.activeDetail(info.tableId)
            if (!full) continue
            // Uses the fields/groups already resolved in Phase B instead of depending on the
            // repository's populate; ensures strip/backfill see the
            // correct `type`/`relationship` of each field.
            if (info.allFields) full.fields = info.allFields
            if (info.groups) full.groups = info.groups
            fullTables.set(info.originalSlug, full)
            const entry = pkg.tables.find(
              (t) => t.structure?.slug === info.originalSlug,
            )
            if (!entry?.data?.rows?.length) {
              rowIdMap.set(info.newSlug, new Map())
              continue
            }
            const map = await this.insertRows({
              table: full,
              rows: entry.data.rows,
              tableName: info.newName,
              payload,
              progress,
              logTag: 'row-insert',
            })
            rowIdMap.set(info.newSlug, map)
          }

          // Phase D: backfill relationships using the row id map
          this.emitProgress(
            payload,
            'relationships',
            progress.processed,
            progress.total,
            null,
            progress.failed,
          )
          for (const info of tableSlugToInfo.values()) {
            const full = fullTables.get(info.originalSlug)
            if (!full) continue
            const entry = pkg.tables.find(
              (t) => t.structure?.slug === info.originalSlug,
            )
            if (!entry?.data?.rows?.length) continue
            await this.relationships.backfillRelationships({
              table: full,
              rows: entry.data.rows,
              rowIdMap,
              ownerSlug: info.newSlug,
            })
          }

          // Phase E: recreate menus
          this.emitProgress(
            payload,
            'menus',
            progress.processed,
            progress.total,
            null,
            progress.failed,
          )
          const importedMenus = await this.importMenu.apply({
            menus: pkg.menus,
            tableSlugToInfo,
            ownerId: payload.actor.id,
            menuRenames,
          })

          const summaries: ImportedTableSummary[] = Array.from(
            tableSlugToInfo.values(),
          ).flatMap((info) => {
            if (!info.tableId) return []
            return [
              { tableId: info.tableId, slug: info.newSlug, name: info.newName },
            ]
          })

          const [first] = summaries
          // The structure already required at least one table; without it the catch answers 500.
          if (!first) throw new Error('Import without a created table')
          const importedFields = Array.from(tableSlugToInfo.values()).reduce(
            (acc, info) =>
              acc + (info.allFields?.filter((f) => !f.native).length || 0),
            0,
          )

          this.emitCompleted(payload, {
            importedFields,
            importedRows: progress.imported,
            importedMenus,
            summaries,
          })

          return right({
            tableId: first.tableId,
            slug: first.slug,
            importedFields,
            importedRows: progress.imported,
            tables: summaries,
            importedMenus,
          })
        },
      )
      if (result.isLeft()) await this.undoImport(created)
      return result
    } catch (error) {
      logger.error({ err: error }, '[tools > import-table][error]')
      await this.undoImport(created)
      this.emitFailed(payload, t('ext_core.import_internal_error'))
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'IMPORT_TABLE_ERROR',
        ),
      )
    }
  }

  /**
   * Counters of the C/D phases, global to the package. `emitStep`: at most ~100
   * row events (1 per 1% of the total) so as not to flood the socket in
   * large imports; the last one is always emitted.
   */
  private newProgress(total: number): RowProgress {
    return {
      total,
      processed: 0,
      failed: 0,
      imported: 0,
      emitStep: Math.max(1, Math.floor(total / 100)),
    }
  }

  /**
   * Phase C of a table: inserts each row without the relationship fields and
   * returns `_originalId -> new _id`. A row that fails counts in `failed` and does not
   * bring down the rest.
   *
   * The creator is always whoever imported. `_originalCreator` comes from the file, so
   * honouring it let the author of the row be chosen by whoever builds the package —
   * forged authorship in the native CREATOR field.
   */
  private async insertRows(args: {
    table: Table
    rows: Array<Merge<RowWriteDocument, { _originalId?: string }>>
    tableName: string
    payload: ImportTableUseCasePayload
    progress: RowProgress
    logTag: string
    /**
     * Fields hidden from the actor's form, when the actor only creates rows
     * in this existing table: each row then goes through the create path's
     * guards (see `admitRow`). Absent, the row goes in as packaged.
     */
    formHidden?: Set<string>
  }): Promise<Map<string, string>> {
    const { table, rows, tableName, payload, progress } = args
    const map = new Map<string, string>()

    for (const row of rows) {
      const stripped = this.relationships.stripRelationshipFields(row, table)
      try {
        let admitted = true
        if (args.formHidden) {
          admitted = await this.admitRow(
            table,
            stripped,
            payload.actor.id,
            args.formHidden,
          )
        }
        if (!admitted) {
          // Denied by the row-access write guard: counts as a failed row,
          // like the other write refusals, and the import goes on.
          progress.failed++
          logger.warn(
            `[tools > import-table][${args.logTag}]: linha recusada pelo guard de escrita`,
          )
        } else {
          const inserted = await this.rows.insertRaw(
            table,
            stripped,
            payload.actor.id,
          )
          if (inserted.isLeft()) {
            // A key with `.` or `$` in the package: the row counts as a failure, like
            // the other write refusals, and does not bring down the import. No
            // translation: the route does not answer this refusal.
            progress.failed++
            logger.error(
              `[tools > import-table][${args.logTag}]: chave inválida "${inserted.value.key}"`,
            )
          } else {
            progress.imported++
            let originalRowId: string | null = null
            if (row._originalId) originalRowId = String(row._originalId)
            if (originalRowId) map.set(originalRowId, inserted.value._id)
          }
        }
      } catch (rowError) {
        progress.failed++
        logger.error(
          { err: rowError },
          `[tools > import-table][${args.logTag}]`,
        )
      }
      progress.processed++
      if (
        progress.processed % progress.emitStep === 0 ||
        progress.processed === progress.total
      ) {
        this.emitProgress(
          payload,
          'rows',
          progress.processed,
          progress.total,
          tableName,
          progress.failed,
        )
      }
    }

    return map
  }

  /**
   * The create path's guards for a package row headed to an existing table
   * the actor only creates rows in: the row-access write decision (deny =
   * `false`), its sanitize (e.g. the visibility value forced for the actor)
   * and the drop of fields hidden from the actor's form. Mutates `row`.
   */
  private async admitRow(
    table: Table,
    row: RowWriteDocument,
    actorUserId: string,
    formHidden: Set<string>,
  ): Promise<boolean> {
    // The package is parsed JSON: no `Date` reaches here, the narrowing is
    // only for the guard's payload type.
    const payload = RowValues.payloadOf(row)

    const allowed = await this.rowGuard.assertCanWrite({
      table,
      row: null,
      actorUserId,
      operation: 'create',
      payload,
    })
    if (allowed.isLeft()) return false

    const sanitized = await this.rowGuard.composeSanitize(
      table._id,
      payload,
      allowed.value,
      table,
      'create',
      null,
    )
    Object.assign(row, sanitized)
    this.fieldVisibility.project(row, formHidden)
    return true
  }

  /**
   * The form-hidden fields of an existing target table, or `undefined` when
   * the actor manages it (UPDATE_TABLE): a manager's data import goes in as
   * packaged, as it always did (backup and migration between installations).
   */
  private async formHiddenFor(
    table: Table,
    actorUserId: string,
  ): Promise<Set<string> | undefined> {
    const user = await this.users.findActiveView(actorUserId)
    const manage = await this.permission.checkTableAccess({
      table,
      userId: actorUserId,
      userRole: UserRoles.resolve(user),
      user,
      requiredPermission: TABLE_PERMISSION.UPDATE_TABLE,
      httpMethod: 'PUT',
    })
    if (manage.allowed) return undefined

    return await this.fieldVisibility.hiddenSlugs({
      fields: table.fields,
      context: 'form',
      userId: actorUserId,
      isOwner: TableOwnership.ownerId(table) === actorUserId,
    })
  }

  /** `completed` on the job feed; no-op without `jobId`. */
  private emitCompleted(
    payload: ImportTableUseCasePayload,
    result: {
      importedFields: number
      importedRows: number
      importedMenus: number
      summaries: ImportedTableSummary[]
    },
  ): void {
    if (!payload.jobId) return
    this.importSocket.emit(payload.actor.id, TABLE_IMPORT_EVENT.COMPLETED, {
      job_id: payload.jobId,
      importedFields: result.importedFields,
      importedRows: result.importedRows,
      importedMenus: result.importedMenus,
      tables: result.summaries.map((s) => ({ slug: s.slug, name: s.name })),
    })
  }

  /** `error` on the job feed, with the flow message; no-op without `jobId`. */
  private emitFailed(
    payload: ImportTableUseCasePayload,
    message: string,
  ): void {
    if (!payload.jobId) return
    this.importSocket.emit(payload.actor.id, TABLE_IMPORT_EVENT.ERROR, {
      job_id: payload.jobId,
      message,
    })
  }

  /**
   * Emits a progress event to the WebSocket feed. No-op when the client
   * did not send `jobId` (an import without real-time tracking).
   */
  private emitProgress(
    payload: ImportTableUseCasePayload,
    phase: TableImportPhase,
    processed: number,
    total: number,
    currentTable: string | null,
    failed: number,
  ): void {
    if (!payload.jobId) return
    this.importSocket.emit(payload.actor.id, TABLE_IMPORT_EVENT.PROGRESS, {
      job_id: payload.jobId,
      phase,
      processed,
      total,
      current_table: currentTable,
      failed,
    })
  }

  // ── Data-only import (rows into existing tables) ────────

  /**
   * Imports data only: matches each package table (by `tableSlug`) with an
   * ALREADY EXISTING table at the target and inserts the rows, remapping the
   * relationships between the package's tables. Creates neither structure nor menus.
   */
  private async importDataOnly(
    t: Translate,
    pkg: NormalizedPackage,
    payload: ImportTableUseCasePayload,
  ): Promise<ImportTableResponse> {
    const entries = pkg.tables
      .map((t) => ({
        slug: t.tableSlug,
        name: t.tableName ?? t.tableSlug ?? '',
        data: t.data,
      }))
      // `normalizePackage` already refuses a non-string `tableSlug` (such as
      // `{ "$regex": "^fo" }`, which enumerated hidden table slugs); the empty
      // one is still dropped here.
      .filter(
        (e): e is { slug: string; name: string; data: typeof e.data } =>
          e.slug !== undefined && e.slug !== '',
      )

    if (entries.length === 0) {
      return left(
        HTTPException.BadRequest(
          t('ext_core.data_table_identity_missing'),
          'DATA_TABLE_IDENTITY_MISSING',
        ),
      )
    }

    // Resolves each slug against an existing (non-trash) table.
    const resolved: Array<{
      table: Table
      slug: string
      name: string
      rows: Array<Merge<RowWriteDocument, { _originalId?: string }>>
    }> = []
    const missing: string[] = []
    for (const e of entries) {
      const table = await this.tables.activeDetailBySlug(e.slug)
      if (!table) {
        missing.push(e.slug)
        continue
      }
      resolved.push({
        table,
        slug: e.slug,
        name: e.name,
        rows: e.data?.rows ?? [],
      })
    }

    if (missing.length > 0) {
      return left(
        HTTPException.BadRequest(
          t('ext_core.import_tables_not_found'),
          'IMPORT_TABLES_NOT_FOUND',
          { tables: missing.join(',') },
        ),
      )
    }

    // The route requires `USE_TABLE_IMPORT_EXPORT`, which is an area capability: it says
    // nothing about WHICH table may receive rows. Without this check, the package chose the
    // target by slug and wrote to any table of the environment. Each resolved
    // table goes through the same access decision as the row routes.
    const denied = await this.denyUnwritableTables(
      t,
      resolved.map((r) => r.table),
      payload.actor.id,
    )
    if (denied) return left(denied)

    try {
      const totalRows = resolved.reduce((acc, r) => acc + r.rows.length, 0)
      const progress = this.newProgress(totalRows)

      // Phase C: inserts the rows (without relationships) and builds the rowIdMap
      // keyed by the table's real slug.
      const rowIdMap = new Map<string, Map<string, string>>()

      for (const r of resolved) {
        const map = await this.insertRows({
          table: r.table,
          rows: r.rows,
          tableName: r.name,
          payload,
          progress,
          logTag: 'data-row-insert',
          formHidden: await this.formHiddenFor(r.table, payload.actor.id),
        })
        rowIdMap.set(r.slug, map)
      }

      // Phase D: rebinds relationships using the rowIdMap.
      this.emitProgress(
        payload,
        'relationships',
        progress.processed,
        progress.total,
        null,
        progress.failed,
      )
      for (const r of resolved) {
        await this.relationships.backfillRelationships({
          table: r.table,
          rows: r.rows,
          rowIdMap,
          ownerSlug: r.slug,
        })
      }

      const summaries: ImportedTableSummary[] = resolved.map((r) => ({
        tableId: r.table._id,
        slug: r.slug,
        name: r.table.name,
      }))

      this.emitCompleted(payload, {
        importedFields: 0,
        importedRows: progress.imported,
        importedMenus: 0,
        summaries,
      })

      const [first] = summaries
      if (!first) throw new Error('Import without a resolved table')
      return right({
        tableId: first.tableId,
        slug: first.slug,
        importedFields: 0,
        importedRows: progress.imported,
        tables: summaries,
        importedMenus: 0,
      })
    } catch (error) {
      logger.error({ err: error }, '[tools > import-table][data-only][error]')
      this.emitFailed(payload, t('ext_core.import_data_internal_error'))
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'IMPORT_TABLE_ERROR',
        ),
      )
    }
  }

  /**
   * Denies the data import when the user cannot create rows in some of the
   * target tables. Returns the error of the first denied one; `null` allows all.
   */
  private async denyUnwritableTables(
    t: Translate,
    tables: Table[],
    actorUserId: string,
  ): Promise<HTTPException | null> {
    const user = await this.users.findActiveView(actorUserId)
    const userRole = UserRoles.resolve(user)

    for (const table of tables) {
      const access = await this.permission.checkTableAccess({
        table,
        userId: actorUserId,
        userRole,
        user,
        requiredPermission: TABLE_PERMISSION.CREATE_ROW,
        httpMethod: 'POST',
      })
      if (!access.allowed) return accessDenialException(t, access.denial)
    }

    return null
  }

  /** The actor's `CREATE_TABLE`, through the same decision as `POST /tables`. */
  private async assertCanCreateTable(
    t: Translate,
    actorUserId: string,
  ): Promise<HTTPException | null> {
    const user = await this.users.findActiveView(actorUserId)

    const access = await this.permission.authorize({
      userId: actorUserId,
      user,
      // Without `userRole` checkTableAccess answers 401 to everyone.
      userRole: UserRoles.resolve(user),
      requiredPermission: TABLE_PERMISSION.CREATE_TABLE,
      httpMethod: 'POST',
    })
    if (!access.allowed) return accessDenialException(t, access.denial)
    return null
  }

  /**
   * The file comes from the user: `fields`/`groups` that are not lists blew
   * up normalization's `.map` and became 500.
   */
  /** The table-slug rules (`TableSlug`), as an import error. */
  private tableSlugError(t: Translate, slug: string): HTTPException | null {
    const error = TableSlug.error(slug, { checkReserved: true })
    if (!error) return null
    return HTTPException.BadRequest(
      t({ key: 'ext_core.invalid_table_slug', params: { error } }),
      'INVALID_TABLE_SLUG',
      { table: slug },
    )
  }

  /**
   * The package that does not match this version's export shape: 422, with the
   * path of each refused value (`errors`).
   */
  private invalidStructure(
    t: Translate,
    errors: Record<string, string>,
  ): HTTPException {
    return HTTPException.UnprocessableEntity(
      t('ext_core.invalid_import_structure'),
      'INVALID_IMPORT_STRUCTURE',
      errors,
    )
  }
}
