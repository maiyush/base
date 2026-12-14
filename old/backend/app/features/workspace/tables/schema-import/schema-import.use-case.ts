import {
  left,
  right,
  FIELD_FORMAT,
  FIELD_TYPE,
  RELATIONSHIP_ON_DELETE,
  TABLE_PERMISSION,
  TABLE_STYLE,
  FieldPresets,
  FIELD_NATIVE_LIST,
  Json,
  ROLE,
  IMPORTABLE_FIELD_TYPES,
  WorkspaceTableSchemaImportContentValidator,
} from '@lowcodejs/shared'
import type {
  Either,
  Field,
  FieldCreatePayload,
  ValueOf,
  SchemaImportField,
  SchemaImportTable,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { FAILSAFE_SCHEMA, load } from 'js-yaml'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { validationOptions, z } from '#core/validator'
import { Table as TableEntity } from '#domain/table/table.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException, { ErrorText } from '#exceptions/http.exception'
import { tableIdDenialException } from '#features/_shared.access-refusal'
import { relationshipMaterializeException } from '#features/_shared.relationship-materialization'
import { RelationshipMaterializationUseCase } from '#features/_shared.relationship-materialization.base'
import { tableProvisionException } from '#features/_shared.table-refusal'
import type { WorkspaceTableSchemaImportPayload } from '#features/workspace/tables/tables.validator'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'
import SlugService from '#services/slug/slug.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'

/**
 * Which field type each `format` belongs to.
 *
 * Total over `FIELD_FORMAT`: a new format in the enum breaks the compilation here
 * instead of silently vanishing from the hint the screen shows when the YAML is wrong.
 */
const FIELD_TYPE_BY_FORMAT = {
  ALPHA_NUMERIC: FIELD_TYPE.TEXT_SHORT,
  INTEGER: FIELD_TYPE.TEXT_SHORT,
  DECIMAL: FIELD_TYPE.TEXT_SHORT,
  URL: FIELD_TYPE.TEXT_SHORT,
  EMAIL: FIELD_TYPE.TEXT_SHORT,
  PASSWORD: FIELD_TYPE.TEXT_SHORT,
  PHONE: FIELD_TYPE.TEXT_SHORT,
  CNPJ: FIELD_TYPE.TEXT_SHORT,
  CPF: FIELD_TYPE.TEXT_SHORT,

  RICH_TEXT: FIELD_TYPE.TEXT_LONG,
  PLAIN_TEXT: FIELD_TYPE.TEXT_LONG,

  DD_MM_YYYY: FIELD_TYPE.DATE,
  MM_DD_YYYY: FIELD_TYPE.DATE,
  YYYY_MM_DD: FIELD_TYPE.DATE,
  DD_MM_YYYY_HH_MM_SS: FIELD_TYPE.DATE,
  MM_DD_YYYY_HH_MM_SS: FIELD_TYPE.DATE,
  YYYY_MM_DD_HH_MM_SS: FIELD_TYPE.DATE,
  DD_MM_YYYY_DASH: FIELD_TYPE.DATE,
  MM_DD_YYYY_DASH: FIELD_TYPE.DATE,
  YYYY_MM_DD_DASH: FIELD_TYPE.DATE,
  DD_MM_YYYY_HH_MM_SS_DASH: FIELD_TYPE.DATE,
  MM_DD_YYYY_HH_MM_SS_DASH: FIELD_TYPE.DATE,
  YYYY_MM_DD_HH_MM_SS_DASH: FIELD_TYPE.DATE,
} as const satisfies Record<
  keyof typeof FIELD_FORMAT,
  ValueOf<typeof FIELD_TYPE>
>

// The hint of an enum is the list of values it accepts. Derived, and not
// rewritten in prose: the three lists below diverged from the enum -- the `type` one
// omitted USER_GROUP, which the importer has always accepted.
const VALID_FIELD_TYPES = IMPORTABLE_FIELD_TYPES.join(', ')
const VALID_TABLE_STYLES = Object.values(TABLE_STYLE).join(', ')

/** The format the field form puts when nobody chooses another. */
const DEFAULT_FORMAT_BY_TYPE: Readonly<
  Partial<Record<ValueOf<typeof FIELD_TYPE>, ValueOf<typeof FIELD_FORMAT>>>
> = {
  [FIELD_TYPE.TEXT_SHORT]: FIELD_FORMAT.ALPHA_NUMERIC,
  [FIELD_TYPE.TEXT_LONG]: FIELD_FORMAT.PLAIN_TEXT,
  [FIELD_TYPE.DATE]: FIELD_FORMAT.DD_MM_YYYY,
}

type Payload = WorkspaceTableSchemaImportPayload

type Response = Either<
  HTTPException,
  {
    created: Array<{ name: string; slug: string; fieldCount: number }>
    errors: Array<{ name: string; message: string }>
  }
>

type PendingRelationship = {
  fieldId: string
  tableSlug: string
  fieldSlug: string
  order: 'asc' | 'desc'
  ownerTableName: string
  ownerTableId: string
}

type CreatedTableRef = {
  _id: string
  slug: string
  fieldsBySlug: Map<string, { _id: string; slug: string }>
}

/**
 * Runs everything and reports at the end: the error is isolated per table and per
 * relationship, a table with an error does not block the others, and there is no
 * rollback of what was already created.
 */
/**
 * A 5 MiB YAML without aliases stays far below this; only alias expansion
 * gets past it.
 */
const MAX_EXPANDED_NODES = 2_000_000

@Service()
export default class WorkspaceTableSchemaImportUseCase extends RelationshipMaterializationUseCase {
  constructor(
    protected readonly slugService: SlugService,
    protected readonly tables: TableRepository,
    protected readonly fields: FieldRepository,
    private readonly userGroups: UserGroupRepository,
    protected readonly rows: RowRepository,
    protected readonly permission: PermissionService,
    private readonly i18n: I18nService,
    protected readonly definitions: RelationshipDefinitionRepository,
    protected readonly tableLifecycle: TableLifecycleService,
    protected readonly date: DateContract,
    protected readonly transaction: UnitOfWork,
  ) {
    super()
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      if (!payload.actor.id) {
        return left(
          HTTPException.BadRequest(t('table.owner_required'), 'OWNER_REQUIRED'),
        )
      }

      let parsed: unknown
      try {
        parsed = load(payload.yaml, { schema: FAILSAFE_SCHEMA })
      } catch (yamlError) {
        const message = ErrorText.errorMessage(
          yamlError,
          t('table.schema_import_yaml_fallback'),
        )
        return left(
          HTTPException.BadRequest(
            t({ key: 'table.invalid_yaml', params: { message } }),
            'INVALID_YAML',
          ),
        )
      }

      // An alias (`*a`) is the same object as its anchor, and `Json.from`
      // copies it at every use: a few hundred bytes of nested anchors grow to
      // billions of nodes and the heap runs out before any validation. The
      // copy only happens when the expanded document fits.
      if (Json.exceedsNodes(parsed, MAX_EXPANDED_NODES)) {
        return left(
          HTTPException.BadRequest(
            t('table.invalid_yaml_too_large'),
            'INVALID_YAML',
          ),
        )
      }

      // No coercion before the validator. `js-yaml` with `FAILSAFE_SCHEMA`
      // returns everything as a string, and the flags of the schema accept
      // `"true"`/`"false"` (`ValidatorRules.boolFlag`) -- that was the only
      // conversion the format needed.
      const normalized = Json.from(parsed)
      const checked = WorkspaceTableSchemaImportContentValidator.safeParse(
        normalized,
        validationOptions(payload.actor.locale),
      )

      if (!checked.success) {
        return left(
          HTTPException.BadRequest(
            t('table.invalid_schema'),
            'INVALID_SCHEMA',
            this.messagesToMap(t, checked.error),
          ),
        )
      }

      const validated = checked.data

      const created: Array<{ name: string; slug: string; fieldCount: number }> =
        []
      const errors: Array<{ name: string; message: string }> = []
      const pendingRelationships: PendingRelationship[] = []
      const batchTables = new Map<string, CreatedTableRef>()

      // PASS 1: creates tables and fields (RELATIONSHIP stays pending)
      for (const tableDef of validated.tables) {
        const slug = this.slugService.normalize(tableDef.name)

        if (batchTables.has(slug)) {
          errors.push({
            name: tableDef.name,
            message: t({
              key: 'table.schema_import_duplicate',
              params: { slug },
            }),
          })
          continue
        }

        // The trash table counts: its collection stays up, and the new one
        // inherited the rows of the discarded one.
        if (await this.tables.slugInUse(slug)) {
          errors.push({
            name: tableDef.name,
            message: t({
              key: 'table.schema_import_slug_taken',
              params: { slug },
            }),
          })
          continue
        }

        try {
          const createdTable = await this.createTable(
            t,
            tableDef,
            slug,
            payload.actor.id,
            pendingRelationships,
          )
          if (createdTable.isLeft()) {
            errors.push({
              name: tableDef.name,
              message: ErrorText.errorMessage(
                createdTable.value,
                t('table.schema_import_create_error'),
              ),
            })
            continue
          }
          const { summary, tableRef } = createdTable.value
          batchTables.set(slug, tableRef)
          created.push(summary)
        } catch (err) {
          // The write refusal (duplicate slug in the driver, model validation)
          // goes into the report with the sentence the route would answer.
          logger.error(
            { err },
            '[workspace/tables > schema-import][table][error]',
          )
          // An unknown error does not come out raw in the report (`backend.md` §5.5).
          const message =
            ErrorTranslation.knownException(t, err)?.message ??
            t('table.schema_import_create_error')
          errors.push({ name: tableDef.name, message })
        }
      }

      // PASS 2: resolve RELATIONSHIPs cross-table
      for (const pending of pendingRelationships) {
        try {
          // The schema carries the slug, but whoever writes by hand puts the name ("Produtos"
          // instead of "produtos"): without the second step the field was born without a
          // relationship and the summary only said "1 com erro".
          const resolved =
            (await this.resolveTargetField(
              pending.tableSlug,
              pending.fieldSlug,
              batchTables,
            )) ??
            (await this.resolveTargetField(
              this.slugService.normalize(pending.tableSlug),
              this.slugService.normalize(pending.fieldSlug),
              batchTables,
            ))

          if (!resolved) {
            errors.push({
              name: pending.ownerTableName,
              message: t({
                key: 'table.schema_import_relationship_invalid',
                params: {
                  table: pending.tableSlug,
                  field: pending.fieldSlug,
                },
              }),
            })
            continue
          }

          // The guard comes **before** the write, and not only inside
          // `materialize`. The target table may be one that already existed and that the
          // actor cannot touch: the route's `TableAccessMiddleware` only covered
          // `CREATE_TABLE`, and `resolveTargetField` finds the table by slug in
          // the whole environment. `materialize` already refused the mirror, but the
          // `findOneAndUpdate` below had already stored on the importer's field the
          // foreign table `_id` and field `_id` — internal ids it
          // then read in its own GET —, and left the field with a
          // half-done relationship: it points to the target, without a definition nor a
          // mirror on the other side. Denying here, the field stays without a
          // relationship and nothing from the other side leaks.
          const access = await this.permission.accessToTableId({
            tableId: resolved.tableId,
            requiredPermission: TABLE_PERMISSION.CREATE_FIELD,
            userId: payload.actor.id,
            httpMethod: 'POST',
          })
          if (access.isLeft()) {
            errors.push({
              name: pending.ownerTableName,
              message: tableIdDenialException(t, access.value).message,
            })
            continue
          }

          const sourceDoc = await this.fields.retargetRelationship(
            pending.fieldId,
            {
              table: { _id: resolved.tableId, slug: resolved.tableSlug },
              field: { _id: resolved.fieldId, slug: resolved.fieldSlug },
              order: pending.order,
            },
            true,
          )
          // The field this import just created was removed meanwhile: it is
          // reported like any other relationship this import could not link.
          if (!sourceDoc) {
            errors.push({
              name: pending.ownerTableName,
              message: t('table.schema_import_relationship_field_removed'),
            })
            continue
          }

          // Like `field/fields/create`: the field is born materialized — definition,
          // mirror field on the target and back-pointers —, otherwise it stays without a storage
          // role (and without an FK in Postgres) and the owner's _schema never
          // knows the link.
          const sourceTable = await this.tables.activeDetail(
            pending.ownerTableId,
          )
          if (!sourceTable) continue
          const materialized = await this.materialize({
            sourceField: sourceDoc,
            sourceTable,
            onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
            mirrorMultiple: false,
            mirrorVisible: false,
            actorUserId: payload.actor.id,
          })
          if (materialized.isLeft()) {
            errors.push({
              name: pending.ownerTableName,
              message: relationshipMaterializeException(t, materialized.value)
                .message,
            })
            continue
          }
          const fresh = await this.tables.detail(pending.ownerTableId)
          if (fresh) {
            const refreshed = await this.tables.writeFieldLayout(
              fresh._id,
              TableEntity.schemaRefresh(fresh),
            )
            if (refreshed) await this.rows.sync(refreshed)
          }
        } catch (err) {
          logger.error(
            { err },
            '[workspace/tables > schema-import][relationship][error]',
          )
          const message =
            ErrorTranslation.knownException(t, err)?.message ??
            t('row.job_unknown_error')
          errors.push({
            name: pending.ownerTableName,
            message: t({
              key: 'table.schema_import_relationship_failed',
              params: { message },
            }),
          })
        }
      }

      // Nothing created is not success: a 201 with only `errors[]` (duplicate
      // schema, slug in use) looked like it worked. With at least one table
      // created the partial 201 stays, with the errors beside it.
      if (created.length === 0 && errors.length > 0)
        return left(
          HTTPException.UnprocessableEntity(
            t('table.schema_import_nothing_created'),
            'SCHEMA_IMPORT_NOTHING_CREATED',
            Object.fromEntries(errors.map((err) => [err.name, err.message])),
          ),
        )

      return right({ created, errors })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/tables > schema-import][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_SCHEMA_IMPORT_ERROR',
        ),
      )
    }
  }

  private async createTable(
    t: Translate,
    tableDef: SchemaImportTable,
    slug: string,
    ownerId: string,
    pendingRelationships: PendingRelationship[],
  ): Promise<
    Either<
      HTTPException,
      {
        summary: { name: string; slug: string; fieldCount: number }
        tableRef: CreatedTableRef
      }
    >
  > {
    // The native slugs enter the set of used ones without being created here:
    // whoever creates them is `provision`, and their only role in this round is not
    // letting a YAML field collide with `creator`, `status` and the like.
    const usedSlugs = new Set<string>(
      FIELD_NATIVE_LIST.map((field) => field.slug),
    )

    const payloads: FieldCreatePayload[] = []
    const pendingBySlug: Array<{
      fieldSlug: string
      relationship: NonNullable<SchemaImportField['relationship']>
    }> = []

    for (const fieldDef of tableDef.fields) {
      const fieldSlug = this.slugService.unique(fieldDef.name, [...usedSlugs])
      usedSlugs.add(fieldSlug)

      payloads.push(this.buildFieldPayload(fieldDef, fieldSlug))

      if (fieldDef.type === FIELD_TYPE.RELATIONSHIP && fieldDef.relationship) {
        pendingBySlug.push({
          fieldSlug,
          relationship: fieldDef.relationship,
        })
      }
    }

    // The refusal becomes an `errors` item in the caller.
    const refusal = TableEntity.provisionRefusal({ slug, fields: payloads })
    if (refusal) return left(tableProvisionException(t, refusal))

    // The natives first, then the requested fields; the store is compiled here:
    // without it the first row write finds an empty schema.
    const natives = await this.fields.openMany([...FIELD_NATIVE_LIST])
    const opened = await this.fields.openMany(payloads)
    const table = await this.tables.open(
      TableEntity.opening({
        name: tableDef.name,
        slug,
        ownerId,
        style: tableDef.style ?? TABLE_STYLE.LIST,
        natives,
        fields: opened,
        registeredGroup: await this.userGroups.findActiveIdBySlug(
          ROLE.REGISTERED,
        ),
      }),
    )
    await this.rows.sync(table)
    const fieldsBySlug = new Map<string, Field>()
    for (const field of [...natives, ...opened])
      fieldsBySlug.set(field.slug, field)

    // The id only exists after creation; pass 2 resolves the target by it.
    for (const pending of pendingBySlug) {
      const created = fieldsBySlug.get(pending.fieldSlug)
      if (!created) continue

      pendingRelationships.push({
        fieldId: created._id,
        tableSlug: pending.relationship.table,
        fieldSlug: pending.relationship.field,
        order: pending.relationship.order,
        ownerTableName: tableDef.name,
        ownerTableId: String(table._id),
      })
    }

    const refs = new Map<string, { _id: string; slug: string }>()
    for (const [fieldSlug, field] of fieldsBySlug) {
      refs.set(fieldSlug, { _id: field._id, slug: field.slug })
    }

    return right({
      summary: {
        name: table.name,
        slug: table.slug,
        fieldCount: payloads.length,
      },
      tableRef: { _id: table._id, slug: table.slug, fieldsBySlug: refs },
    })
  }

  private async resolveTargetField(
    tableSlug: string,
    fieldSlug: string,
    batchTables: Map<string, CreatedTableRef>,
  ): Promise<{
    tableId: string
    tableSlug: string
    fieldId: string
    fieldSlug: string
  } | null> {
    const inBatch = batchTables.get(tableSlug)
    if (inBatch) {
      const field = inBatch.fieldsBySlug.get(fieldSlug)
      if (!field) return null
      return {
        tableId: inBatch._id,
        tableSlug: inBatch.slug,
        fieldId: field._id,
        fieldSlug: field.slug,
      }
    }

    const dbTable = await this.tables.activeDetailBySlug(tableSlug)
    if (!dbTable) return null

    const populated = dbTable.fields.find((f) => f.slug === fieldSlug)
    if (populated?.slug) {
      return {
        tableId: dbTable._id,
        tableSlug: dbTable.slug,
        fieldId: populated._id,
        fieldSlug: populated.slug,
      }
    }

    for (const fieldRef of dbTable.fields) {
      const field = await this.fields.findActiveById(fieldRef._id)
      if (field?.slug === fieldSlug) {
        return {
          tableId: dbTable._id,
          tableSlug: dbTable.slug,
          fieldId: field._id,
          fieldSlug: field.slug,
        }
      }
    }

    return null
  }

  private buildFieldPayload(
    fieldDef: SchemaImportField,
    fieldSlug: string,
  ): FieldCreatePayload {
    let dropdown: Array<{ id: string; label: string; color: string | null }> =
      []
    if (fieldDef.type === FIELD_TYPE.DROPDOWN) {
      dropdown = fieldDef.options.map((opt) => ({
        id: crypto.randomUUID(),
        label: opt.label,
        color: opt.color ?? null,
      }))
    }

    return FieldPresets.create({
      name: fieldDef.name,
      slug: fieldSlug,
      type: fieldDef.type,
      required: fieldDef.required,
      multiple: fieldDef.multiple,
      // Without `format` the imported field did not have the format the screen gives by
      // default: TEXT_SHORT without any validation, DATE without a mask.
      format: fieldDef.format ?? DEFAULT_FORMAT_BY_TYPE[fieldDef.type] ?? null,
      showInFilter: fieldDef.showInFilter,
      permissions: FieldPresets.permissions(
        fieldDef.showInList,
        fieldDef.showInForm,
        fieldDef.showInDetail,
      ),
      // The field accepts text, a list or nothing; missing is the same as nothing.
      defaultValue: fieldDef.defaultValue ?? null,
      // `relationship` resolved in pass 2.
      dropdown,
    })
  }

  /**
   * The Zod issues, flattened into path -> text.
   *
   * The path is dotted (`tables.0.fields.2.type`), so it is the key
   * and also the source of the "tabela #1 > campo #3" the screen shows.
   */
  private messagesToMap(
    t: Translate,
    error: z.ZodError,
  ): Record<string, string> {
    const map: Record<string, string> = {}

    for (const issue of error.issues) {
      const key = issue.path.join('.') || '_'
      if (map[key]) continue

      let field = key
      if (key === '_') field = ''

      map[key] = this.humanizeIssue(t, field, issue)
    }

    return map
  }

  /**
   * The message the screen shows for an error of the imported schema.
   *
   * A value outside the enum: the useful hint is the list of valid values of that
   * key, and not "invalid value". Outside those three, the validator's own message
   * holds, already in the importer's language.
   */
  private humanizeIssue(
    t: Translate,
    field: string,
    issue: z.core.$ZodIssue,
  ): string {
    const { message } = issue
    const path = field.split('.')
    const location = this.locationFromPath(t, path)
    const last = path.at(-1) ?? ''

    const HINT_BY_KEY: Record<string, string> = {
      type: t({
        key: 'table.schema_import_hint_type',
        params: { location, types: VALID_FIELD_TYPES },
      }),
      style: t({
        key: 'table.schema_import_hint_style',
        params: { location, styles: VALID_TABLE_STYLES },
      }),
      format: t({
        key: 'table.schema_import_hint_format',
        params: { location, formats: this.formatsByType(t) },
      }),
    }

    if (issue.code === 'invalid_value' || issue.code === 'invalid_union') {
      const hint = HINT_BY_KEY[last]
      if (hint) return hint
    }

    if (issue.code === 'too_small' && issue.origin === 'array') {
      return t({
        key: 'table.schema_import_empty_list',
        params: { location, message },
      })
    }

    return `${location}: ${message}`
  }

  /** "Para TEXT_SHORT: ALPHA_NUMERIC, ... Para DATE: ...", in enum order. */
  private formatsByType(t: Translate): string {
    const byType = new Map<string, Array<string>>()

    for (const [format, type] of Object.entries(FIELD_TYPE_BY_FORMAT)) {
      const formats = byType.get(type) ?? []
      formats.push(format)
      byType.set(type, formats)
    }

    return [...byType]
      .map(([type, formats]) =>
        t({
          key: 'table.schema_import_formats_of',
          params: { type, formats: formats.join(', ') },
        }),
      )
      .join(' ')
  }

  /**
   * "tables.0.fields.2.type" -> "tabela #1 > campo #3 > (type)".
   *
   * The path comes as dotted text, so the index arrives as `'0'` and not as a
   * number -- and that is why the conversion is explicit.
   */
  private locationFromPath(t: Translate, path: ReadonlyArray<string>): string {
    if (path.length === 0) return t('table.schema_import_root')
    if (path[0] !== 'tables') return path.join('.')

    const parts: string[] = []
    const table = Number(path[1])
    if (Number.isInteger(table))
      parts.push(
        t({
          key: 'table.schema_import_table_at',
          params: { position: String(table + 1) },
        }),
      )

    const field = Number(path[3])
    if (path[2] === 'fields' && Number.isInteger(field)) {
      parts.push(
        t({
          key: 'table.schema_import_field_at',
          params: { position: String(field + 1) },
        }),
      )
      if (path.length > 4) parts.push(`(${path.slice(4).join('.')})`)
    } else if (path.length > 2) {
      parts.push(path.slice(2).join('.'))
    }

    return parts.join(' > ')
  }
}
