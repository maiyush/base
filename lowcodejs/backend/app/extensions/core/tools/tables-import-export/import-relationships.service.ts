import {
  FIELD_TYPE,
  RELATIONSHIP_ON_DELETE,
  RELATIONSHIP_SIDE,
  RowValues,
} from '@lowcodejs/shared'
import type {
  Field,
  RelationshipBindRefusal,
  RelationshipDefinition,
  RelationshipEndpoint,
  Table,
  Merge,
  RowFieldGroupItem,
  RowFieldItem,
  RowFormattableValue,
  RowWriteDocument,
  RowWriteValue,
  GroupConfiguration,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { right } from '#core/either'
import type { Either } from '#core/either'
import { logger } from '#core/logger'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { ObjectIds } from '#repositories/shared/object-id'
import { DateContract } from '#services/date/date.contract'
import RelationshipRemapService from '#services/relationship-remap/relationship-remap.service'
import RowService from '#services/row/row.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'

import type { ExportedField } from './export-table.types'
import {
  RESERVED_GROUP_ITEM_KEYS,
  RESERVED_ROW_KEYS,
} from './import-table.constants'
import type { PackagedStructure } from './import-table.types'

/**
 * Binds a definition to its two fields: the use-case's
 * `RelationshipMaterializationUseCase.bindDefinition`, passed in because that
 * orchestration lives with the use-cases.
 */
export type BindDefinition = (params: {
  readonly definition: RelationshipDefinition
  readonly routeTableSlug: string
  readonly actorUserId: string
}) => Promise<Either<RelationshipBindRefusal, null>>

export type ImportTableInfo = {
  structure: PackagedStructure
  newSlug: string
  fieldSlugToId?: Map<string, string>
  tableId?: string
  allFields?: Field[]
  groups?: GroupConfiguration[]
}

export type ImportTableInfoBySlug = Map<
  string,
  {
    newSlug: string
    tableId?: string
    fieldSlugToId?: Map<string, string>
  }
>

/** One side of a package definition, already with the new table and field. */
type PackagedEnd = {
  readonly info: ImportTableInfo
  readonly exported: ExportedField
  readonly endpoint: RelationshipEndpoint
}

type PackagedPair = { source?: PackagedEnd; target?: PackagedEnd }

/**
 * The import's relationship phase: create the package's `RelationshipDefinition`s
 * pointing to the freshly created tables, take the relationship fields out of the row
 * before storing it, and reconnect them afterwards — when the new ids
 * of both sides finally exist.
 *
 * It came out of `ImportTableUseCase`, which still had 1239 lines. It is a phase with
 * its own order: it happens **between** the creation of the table and that of the rows, and
 * depends on both having already happened for the other side.
 */
@Service()
export default class ImportRelationshipsService {
  constructor(
    private readonly rowService: RowService,
    private readonly relationshipRemap: RelationshipRemapService,
    private readonly definitions: RelationshipDefinitionRepository,
    private readonly tableLifecycle: TableLifecycleService,
    private readonly fields: FieldRepository,
    private readonly date: DateContract,
  ) {}

  /** Materializes the package definitions between the already created tables. */
  async resolvePackageRelationships(
    info: ImportTableInfo,
    tableSlugToInfo: ImportTableInfoBySlug,
  ): Promise<void> {
    if (!info.tableId || !info.allFields || !info.fieldSlugToId) return

    const resolveOne = async (
      exported: ExportedField,
      currentFieldId: string,
    ): Promise<Field | null> => {
      if (exported.type !== FIELD_TYPE.RELATIONSHIP || !exported.relationship) {
        return null
      }
      const ref = tableSlugToInfo.get(exported.relationship.tableSlug)
      if (!ref?.tableId || !ref.fieldSlugToId) return null
      const targetFieldId = ref.fieldSlugToId.get(
        exported.relationship.fieldSlug,
      )
      if (!targetFieldId) return null
      // Only the target changes (preserves the `side`/`mirror`/`onDelete`/`storage` the
      // package brought). A field born with `relationship: null` receives the
      // whole object: the import creates those fields.
      return this.relationshipRemap.retargetField(
        currentFieldId,
        {
          table: { _id: ref.tableId, slug: ref.newSlug },
          field: { _id: targetFieldId, slug: exported.relationship.fieldSlug },
          order: exported.relationship.order,
        },
        { wholeWhenUnset: true },
      )
    }

    let touched = false
    const updatedAllFields = [...info.allFields]

    for (const exported of info.structure.fields) {
      const id = info.fieldSlugToId.get(exported.slug)
      if (!id) continue
      const updated = await resolveOne(exported, id)
      if (updated) {
        touched = true
        const idx = updatedAllFields.findIndex((f) => f._id === id)
        if (idx >= 0) updatedAllFields[idx] = updated
      }
    }

    let updatedGroups: typeof info.groups = []
    if (info.groups) updatedGroups = [...info.groups]
    for (const [gi, group] of (info.structure.groups || []).entries()) {
      const gconf = updatedGroups[gi]
      if (!gconf) continue
      const newGroupFields = [...gconf.fields]
      for (const exported of group.fields) {
        const idInGroup = newGroupFields.find((f) => f.slug === exported.slug)
        if (!idInGroup) continue
        const updated = await resolveOne(exported, idInGroup._id)
        if (updated) {
          touched = true
          const idx = newGroupFields.findIndex((f) => f._id === idInGroup._id)
          if (idx >= 0) newGroupFields[idx] = updated
          const idxAll = updatedAllFields.findIndex(
            (f) => f._id === idInGroup._id,
          )
          if (idxAll >= 0) updatedAllFields[idxAll] = updated
        }
      }
      updatedGroups[gi] = this.relationshipRemap.withGroupFields(
        gconf,
        newGroupFields,
      )
    }

    if (touched) {
      await this.relationshipRemap.saveSchema(
        info.tableId,
        updatedAllFields,
        updatedGroups,
      )
      info.allFields = updatedAllFields
      info.groups = updatedGroups
    }
  }

  /**
   * Binds to a new `RelationshipDefinition` each pair of package fields that
   * came from the same definition (`relationship.relationshipId` + `side`). Without the
   * definition the field has no storage role, and the backfill write
   * discarded the link. Runs after phase B: both fields already point
   * to the new tables.
   */
  async bindPackageRelationships(
    infos: ImportTableInfo[],
    actorUserId: string,
    bindDefinition: BindDefinition,
  ): Promise<Either<RelationshipBindRefusal, null>> {
    const pairs = new Map<string, PackagedPair>()
    for (const info of infos) {
      for (const exported of info.structure.fields) {
        const fieldId = info.fieldSlugToId?.get(exported.slug)
        const key = exported.relationship?.relationshipId
        if (exported.type !== FIELD_TYPE.RELATIONSHIP) continue
        if (!info.tableId || !fieldId || !key) continue
        const end: PackagedEnd = {
          info,
          exported,
          endpoint: {
            table: { _id: info.tableId, slug: info.newSlug },
            field: { _id: fieldId, slug: exported.slug },
            visible: exported.relationship?.visible ?? true,
            label: exported.name,
          },
        }
        const pair = pairs.get(key) ?? {}
        if (exported.relationship?.side === RELATIONSHIP_SIDE.SOURCE)
          pair.source = end
        if (exported.relationship?.side === RELATIONSHIP_SIDE.TARGET)
          pair.target = end
        pairs.set(key, pair)
      }
    }

    for (const { source, target } of pairs.values()) {
      // Only one side in the package (the other table was left out of it, or the field was
      // hidden from whoever exported): without a pair, the field stays as it was.
      if (!source || !target) continue
      const onDelete =
        Object.values(RELATIONSHIP_ON_DELETE).find(
          (policy) => policy === source.exported.relationship?.onDelete,
        ) ?? RELATIONSHIP_ON_DELETE.SET_NULL
      const definition = await this.definitions.define({
        source: source.endpoint,
        target: target.endpoint,
        onDelete,
        createdAt: this.date.now(),
      })
      // Both tables were just born from the actor; the "rota" one is the source.
      const bound = await bindDefinition({
        definition,
        routeTableSlug: source.endpoint.table.slug,
        actorUserId,
      })
      if (bound.isLeft()) return bound
      await this.tableLifecycle.ensurePivot(definition)

      // Phases C/D read `info.allFields`: the field needs the
      // `relationshipId`/`side` the bind has just stored.
      for (const end of [source, target]) {
        const fresh = await this.fields.findActiveById(end.endpoint.field._id)
        if (!fresh || !end.info.allFields) continue
        end.info.allFields = end.info.allFields.map((field) => {
          if (field._id === fresh._id) return fresh
          return field
        })
      }
    }
    return right(null)
  }

  // ── Phase C/D: rows + backfill ────────────────────────────

  /**
   * The row without the relationship fields. Their value is a package id, which
   * does not exist at the target yet; reconnecting is the backfill's job.
   */
  stripRelationshipFields(
    row: RowWriteDocument,
    table: Table,
  ): RowWriteDocument {
    const stripped: RowWriteDocument = {}
    const relationshipSlugs = new Set<string>()
    for (const f of table.fields) {
      if (f.type === FIELD_TYPE.RELATIONSHIP) relationshipSlugs.add(f.slug)
    }
    for (const [key, value] of Object.entries(row)) {
      if (RESERVED_ROW_KEYS.has(key)) continue
      if (relationshipSlugs.has(key)) continue
      // For FIELD_GROUP, strip relationships within each subrow
      const fg = table.groups?.find((g) => g.slug === key)
      if (fg && RowValues.isList(value)) {
        const subSlugs = new Set(
          fg.fields
            .filter((f) => f.type === FIELD_TYPE.RELATIONSHIP)
            .map((f) => f.slug),
        )
        stripped[key] = value
          .filter((sub) => RowValues.isGroupItem(sub))
          .map((sub) => {
            const cleaned: RowFieldGroupItem = {}
            for (const [k, v] of Object.entries(sub)) {
              // `_originalCreator` falls along with `_originalId`: whoever builds the
              // package does not choose the author of the subdocument (nor the natives).
              if (RESERVED_GROUP_ITEM_KEYS.has(k)) continue
              if (subSlugs.has(k)) continue
              cleaned[k] = v
            }
            return cleaned
          })
        continue
      }
      stripped[key] = value
    }
    return stripped
  }

  /** Reconnects the relationships, now with the target ids. */
  async backfillRelationships(args: {
    table: Table
    rows: Array<Merge<RowWriteDocument, { _originalId?: string }>>
    rowIdMap: Map<string, Map<string, string>>
    ownerSlug: string
  }): Promise<void> {
    const { table, rows, rowIdMap, ownerSlug } = args
    const myMap = rowIdMap.get(ownerSlug)
    if (!myMap) return

    const relationshipFields = table.fields.filter(
      (f) => f.type === FIELD_TYPE.RELATIONSHIP && f.relationship,
    )
    const groupRelationships = new Map<string, Field[]>()
    for (const g of table.groups || []) {
      const rels = g.fields.filter(
        (f) => f.type === FIELD_TYPE.RELATIONSHIP && f.relationship,
      )
      if (rels.length) groupRelationships.set(g.slug, rels)
    }

    if (relationshipFields.length === 0 && groupRelationships.size === 0) {
      return
    }

    for (const row of rows) {
      let originalRowId: string | null = null
      if (row._originalId) originalRowId = String(row._originalId)
      let newRowId: string | null | undefined = null
      if (originalRowId) newRowId = myMap.get(originalRowId)
      if (!newRowId) continue

      const updateData: RowWriteDocument = {}

      for (const field of relationshipFields) {
        const raw = row[field.slug]
        if (raw === undefined || raw === null) continue
        const targetSlug = field.relationship?.table.slug
        if (!targetSlug) continue
        const remapped = this.remapRelationshipValue(raw, targetSlug, rowIdMap)
        if (remapped === undefined) continue
        updateData[field.slug] = remapped
      }

      for (const [groupSlug, rels] of groupRelationships.entries()) {
        const subRows = row[groupSlug]
        if (!RowValues.isList(subRows)) continue
        const newSubRows = subRows
          .filter((sub) => RowValues.isGroupItem(sub))
          .map((sub) => {
            const updated: RowFieldGroupItem = { ...sub }
            for (const f of rels) {
              const raw = sub[f.slug]
              const targetSlug = f.relationship?.table.slug
              if (raw === undefined || raw === null || !targetSlug) continue
              const remapped = this.remapRelationshipValue(
                raw,
                targetSlug,
                rowIdMap,
              )
              if (remapped !== undefined) updated[f.slug] = remapped
            }
            return updated
          })
        updateData[groupSlug] = newSubRows
      }

      if (Object.keys(updateData).length === 0) continue

      try {
        await this.rowService.update({
          table,
          _id: newRowId,
          data: updateData,
        })
      } catch (err) {
        logger.error({ err: err }, '[tools > import-table][row-backfill]')
      }
    }
  }

  private remapRelationshipValue(
    value: RowWriteValue | RowFormattableValue,
    targetTableSlug: string,
    rowIdMap: Map<string, Map<string, string>>,
  ): string | string[] | undefined {
    const target = rowIdMap.get(targetTableSlug)
    const remapOne = (
      v: RowWriteValue | RowFormattableValue | RowFieldItem | RowFieldGroupItem,
    ): string | null => {
      const id = ObjectIds.idOfOrNull(v)
      if (!id) return null
      // Only the id the package brought and that was remapped in this
      // import counts. An outside id (a table outside the package, or a row the package
      // did not include) was kept raw, and matched the target row that by
      // chance had that `_id` -- a link to a record whoever imports
      // never chose nor needed to see.
      return target?.get(id) ?? null
    }
    if (RowValues.isList(value)) {
      const ids = [...value]
        .map(remapOne)
        .filter((v): v is string => Boolean(v))
      // The row has just been born without a link: the empty list would only undo what
      // the other side of the definition already stored (the REVERSE mirror orphans the
      // children), and the order of the tables in the package decided who won.
      if (ids.length === 0) return undefined
      return ids
    }
    const single = remapOne(value)
    return single ?? undefined
  }
}
