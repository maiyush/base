/**
 * One-off remodel (MANUAL, outside the boot): converts a FIELD_GROUP used as a
 * "fake relationship" (embedded subdocuments inside the parent record) into an
 * INDEPENDENT TABLE + RelationshipDefinition (1:N) + one RelationshipLink per item.
 *
 * Scenario (e.g.): the `equipamento` table has an `agendamentos` group whose
 * items live embedded in `row.agendamentos[]`. That is not an association between
 * tables (it is composition), so there is no own table, CRUD, menu nor consistent
 * filtering. This script extracts each item into a new table
 * (`equipamento-agendamentos`) and links them through links: `equipamento (1) to C (N)`.
 *
 * It is DESTRUCTIVE when `--drop-group` is used and requires a backup. So:
 *  - dry-run by default: only analyzes and prints the plan (no writes);
 *  - `--apply` writes, and requires `--i-have-backup`;
 *  - `--drop-group` (optional, only with `--apply`) removes the group and the embedded data from the
 *    source AFTER validating the count (embedded item == record in C == link).
 *  - it is NOT idempotent by marker: it depends on a human decision per table/group.
 *    Legitimate composition and a fake relationship have the same shape in the database, and
 *    converting all of them on boot would destroy the compositions.
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/remodels/migrate-fieldgroup-to-relationship.ts --table=equipamento --group=agendamentos
 *   node --import @swc-node/register/esm-register database/remodels/migrate-fieldgroup-to-relationship.ts --table=equipamento --group=agendamentos --apply --i-have-backup
 *   node --import @swc-node/register/esm-register database/remodels/migrate-fieldgroup-to-relationship.ts --table=equipamento --group=agendamentos --apply --i-have-backup --drop-group
 *
 * Environment variables required:
 *   DATABASE_URL     - MongoDB connection string
 *   DB_DATABASE      - System database name (tables, fields, relationship-*)
 *   DB_DATA_DATABASE - Data database name (dynamic row collections)
 */

import {
  FIELD_TYPE,
  RELATIONSHIP_ON_DELETE,
  ROLE,
  ROW_STATUS,
  TABLE_PROFILE,
  TABLE_STYLE,
  TABLE_TYPE,
  TablePresets,
  TableSchemas,
} from '@lowcodejs/shared'
import type {
  Field,
  TableSchema,
  RowCollectionDocument,
} from '@lowcodejs/shared'
import { ObjectId, type Db } from 'mongodb'

import DateService from '#services/date/date.service'
import SlugService from '#services/slug/slug.service'

import { FieldOrder } from '../migrations/_shared.field-order'
import { RelationshipMigration } from '../migrations/_shared.relationship-migration'
import { MigrationRunner } from '../runners/migration-runner'
import { RemodelRunner } from '../runners/remodel-runner'
import { TaskLogger } from '../runners/task-logger'

// The remodel runs outside the DI container, so it instantiates directly. SlugService
// is pure (constructor without arguments).
const slugService = new SlugService(new DateService())

const TITLE = 'Remodel FIELD_GROUP para relacionamento'

type FieldDoc = {
  _id: ObjectId
  name?: string
  slug: string
  type?: string
  required?: boolean
  multiple?: boolean
  native?: boolean
  group?: { slug?: string; _id?: ObjectId } | null
}

type GroupConfig = {
  _id?: ObjectId
  slug: string
  name?: string
  fields?: ObjectId[]
}

type TableDoc = {
  _id: ObjectId
  name?: string
  slug: string
  owner?: ObjectId
  fields?: ObjectId[]
  groups?: GroupConfig[]
  fieldOrderList?: ObjectId[]
  fieldOrderForm?: ObjectId[]
  fieldOrderFilter?: ObjectId[]
  fieldOrderDetail?: ObjectId[]
  /** The table's workspace; `null`/missing is the installation plane. */
  workspace?: ObjectId | null
}

type Args = {
  readonly table: string
  readonly group: string
  readonly apply: boolean
  readonly haveBackup: boolean
  readonly dropGroup: boolean
}

class MigrateFieldgroupToRelationship {
  static parseArgs(argv: readonly string[]): Args | null {
    const table = RemodelRunner.argValue(argv, 'table') ?? ''
    const group = RemodelRunner.argValue(argv, 'group') ?? ''
    if (!table || !group) return null
    return {
      table,
      group,
      ...RemodelRunner.remodelFlags(argv),
      dropGroup: argv.includes('--drop-group'),
    }
  }

  /**
   * The new table's `_schema` comes from **`TableSchemas`**, the same one the
   * application uses on every field creation and edit.
   *
   * Before, this file had its own version: a chain of `if`s comparing
   * `field.type` with a string literal (`'FILE'`, `'USER'`, ...), with the comment
   * admitting that it "mirrors the TableSchemaBuilder enough". A manual mirror
   * does not keep up: a new field type did not exist there, fell into the string fallback
   * and the table was born with the wrong schema — silently.
   *
   * The computation is pure (`TableSchemas`, in `shared/`): the standalone script
   * calls it directly, without the container.
   */
  static buildSchema(fields: FieldDoc[]): TableSchema {
    // `FieldDoc` is the slice the script reads from raw Mongo; the builder asks for a whole
    // `Field`. The boundary is genuine — a Mongo document, with no compile-time
    // type —, and the keys the builder looks at are all filled
    // here.
    const typed = fields.map((field): Field => {
      const doc = {
        ...field,
        _id: String(field._id),
        name: field.name ?? field.slug,
        type: field.type ?? FIELD_TYPE.TEXT_SHORT,
        required: Boolean(field.required),
        multiple: Boolean(field.multiple),
      }

      // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- `mongodb` package boundary: raw driver document, untyped; see the comment above
      return doc as unknown as Field
    })

    return TableSchemas.of(typed)
  }

  // Clones an existing Field doc (native or group subfield) with a new _id, outside
  // any group, fresh timestamps. Reusing real docs avoids getting the
  // shape of native fields wrong.
  static cloneFieldDoc(
    source: RowCollectionDocument,
    now: Date,
  ): RowCollectionDocument {
    const clone: RowCollectionDocument = { ...source }
    clone._id = new ObjectId()
    clone.group = null
    clone.createdAt = now
    clone.updatedAt = now
    clone.trashed = false
    clone.trashedAt = null
    return clone
  }

  static async uniqueTableSlug(systemDb: Db, base: string): Promise<string> {
    const tablesCol = systemDb.collection('tables')
    let candidate = base
    let counter = 2
    while (await tablesCol.findOne({ slug: candidate })) {
      candidate = `${base}-${counter}`
      counter++
    }
    return candidate
  }

  static async migrate(): Promise<void> {
    const logger = new TaskLogger(TITLE)
    const args = MigrateFieldgroupToRelationship.parseArgs(
      process.argv.slice(2),
    )

    if (!args) {
      logger.failed(
        'Uso: --table=<slug> --group=<id|slug> [--apply --i-have-backup] [--drop-group]',
      )
      process.exit(1)
    }
    RemodelRunner.assertBackup(
      args,
      logger,
      'operação destrutiva; faça backup do MongoDB antes',
    )

    const { client, systemDb, dataDb } =
      await RemodelRunner.openRemodelDatabases(logger)

    try {
      logger.running()

      const tablesCol = systemDb.collection<TableDoc>('tables')
      const fieldsCol = systemDb.collection<FieldDoc>('fields')

      const sourceTable = await tablesCol.findOne({ slug: args.table })
      if (!sourceTable) {
        logger.failed(`Tabela "${args.table}" não encontrada`)
        return
      }

      // Everything the remodel creates (table C, fields, definition, links) is born
      // in the plane of the source table. Without this the documents went without
      // `workspace` -- they fell into the installation plane, invisible from the workspace
      // where the source lives, and the new table "vanished".
      const scope: ObjectId | null = sourceTable.workspace ?? null

      // C's rows go to `DB_DATA_DATABASE`, which is the data database of the
      // default workspace and of the installation. A workspace with its own database would require
      // `dataDbOf(workspace)`: refuses instead of writing to the wrong database.
      if (scope) {
        const workspace = await systemDb
          .collection<{ dataDatabase?: string }>('workspaces')
          .findOne({ _id: scope })
        if (
          workspace?.dataDatabase &&
          workspace.dataDatabase !== dataDb.databaseName
        ) {
          logger.failed(
            `A tabela "${args.table}" é de um ambiente com banco de dados próprio ` +
              `("${workspace.dataDatabase}"). Este remodel só grava no banco padrão.`,
          )
          return
        }
      }

      // Resolves the group (by _id or slug) and the parent FIELD_GROUP field (whose slug is the
      // key of the embedded array in the rows).
      const groups = sourceTable.groups ?? []
      let group: GroupConfig | null = null
      for (const candidate of groups) {
        if (candidate.slug === args.group) group = candidate
        if (candidate._id && String(candidate._id) === args.group) {
          group = candidate
        }
      }
      if (!group) {
        logger.failed(
          `Grupo "${args.group}" não encontrado na tabela "${args.table}"`,
        )
        return
      }

      const groupFieldSlug = group.slug
      const subFieldIds = group.fields ?? []
      const subFields = await fieldsCol
        .find({ _id: { $in: subFieldIds } })
        .toArray()
      if (subFields.length === 0) {
        logger.failed(`Grupo "${args.group}" não tem subcampos`)
        return
      }

      // Reads the embedded items of every row of the source.
      const sourceCol = dataDb.collection(sourceTable.slug)
      const sourceRows = await sourceCol
        .find({ [groupFieldSlug]: { $exists: true, $nin: [null, []] } })
        .toArray()

      let totalItems = 0
      for (const row of sourceRows) {
        const items = row[groupFieldSlug]
        if (Array.isArray(items)) totalItems += items.length
      }

      const newTableSlug =
        await MigrateFieldgroupToRelationship.uniqueTableSlug(
          systemDb,
          slugService.normalize(`${sourceTable.slug}-${groupFieldSlug}`),
        )

      logger.item(
        `Origem: ${sourceTable.slug} | grupo: ${groupFieldSlug} | subcampos: ${subFields.length}`,
      )
      logger.item(
        `Nova tabela: ${newTableSlug} | rows com itens: ${sourceRows.length} | itens embedded: ${totalItems}`,
      )

      if (!args.apply) {
        logger.done(
          'DRY-RUN (nenhuma escrita). Reexecute com --apply --i-have-backup para aplicar.',
        )
        return
      }

      const now = new Date()

      // 1. C's fields: clones of the source's native fields + clones of the subfields.
      const sourceNativeDocs = await fieldsCol
        .find({ _id: { $in: sourceTable.fields ?? [] }, native: true })
        .toArray()

      const newFieldDocs: RowCollectionDocument[] = []
      for (const native of sourceNativeDocs) {
        newFieldDocs.push(
          MigrateFieldgroupToRelationship.cloneFieldDoc(native, now),
        )
      }
      const subFieldSlugByClone: { slug: string }[] = []
      for (const sub of subFields) {
        const clone = MigrateFieldgroupToRelationship.cloneFieldDoc(sub, now)
        newFieldDocs.push(clone)
        subFieldSlugByClone.push({ slug: sub.slug })
      }

      const newFieldsTyped: FieldDoc[] = newFieldDocs.map((doc): FieldDoc => {
        return {
          _id: ObjectId.createFromHexString(String(doc._id)),
          slug: String(doc.slug),
          type: String(doc.type ?? ''),
          multiple: Boolean(doc.multiple),
          native: Boolean(doc.native),
        }
      })

      // 2. Relationship source(1) to C(N): field in the source (multiple) + mirror in C.
      const definitionId = new ObjectId()
      const sourceRelFieldId = new ObjectId()
      const mirrorFieldId = new ObjectId()
      const newTableId = new ObjectId()
      const newTableName = `${sourceTable.name ?? sourceTable.slug} - ${group.name ?? groupFieldSlug}`
      const sourceRelSlug = slugService.normalize(`${groupFieldSlug}-rel`)
      const mirrorSlug = slugService.normalize(`${sourceTable.slug}-rel`)

      const newTableStub: TableDoc = {
        _id: newTableId,
        name: newTableName,
        slug: newTableSlug,
      }

      const mirrorDoc = RelationshipMigration.buildRelationshipFieldDoc({
        _id: mirrorFieldId,
        name: sourceTable.name ?? sourceTable.slug,
        slug: mirrorSlug,
        multiple: false,
        visible: true,
        allowCreateRelationshipRecords: true,
        refTable: sourceTable,
        refField: { _id: sourceRelFieldId, slug: sourceRelSlug },
        relationshipId: definitionId,
        now,
      })
      newFieldDocs.push(mirrorDoc)
      newFieldsTyped.push({
        _id: mirrorFieldId,
        slug: mirrorSlug,
        type: FIELD_TYPE.RELATIONSHIP,
        multiple: false,
      })

      const sourceRelDoc = RelationshipMigration.buildRelationshipFieldDoc({
        _id: sourceRelFieldId,
        name: group.name ?? groupFieldSlug,
        slug: sourceRelSlug,
        multiple: true,
        visible: true,
        allowCreateRelationshipRecords: true,
        refTable: newTableStub,
        refField: { _id: mirrorFieldId, slug: mirrorSlug },
        relationshipId: definitionId,
        now,
      })

      // 3. Persists C's fields, table C and the source's relationship field.
      // Untyped handle for the inserts of raw docs (dynamic Record): the
      // typed collections above serve the queries; the docs built here are raw.
      const fieldsWriteCol = systemDb.collection('fields')
      await fieldsWriteCol.insertMany(
        newFieldDocs.map((doc) => ({ ...doc, workspace: scope })),
      )
      await fieldsWriteCol.insertOne({ ...sourceRelDoc, workspace: scope })

      const registeredGroup = await systemDb
        .collection('user-groups')
        .findOne({ slug: ROLE.REGISTERED, workspace: scope })
      let registeredGroupId: string | null = null
      if (registeredGroup?._id) registeredGroupId = String(registeredGroup._id)

      const newFieldIds = newFieldDocs.map((doc): ObjectId =>
        ObjectId.createFromHexString(String(doc._id)),
      )

      await systemDb.collection('tables').insertOne({
        _id: newTableId,
        name: newTableName,
        slug: newTableSlug,
        type: TABLE_TYPE.TABLE,
        style: TABLE_STYLE.LIST,
        owner: sourceTable.owner,
        permissions: TablePresets.defaultPermissions(registeredGroupId),
        members: [{ user: sourceTable.owner, profile: TABLE_PROFILE.OWNER }],
        fields: newFieldIds,
        fieldOrderList: newFieldIds,
        fieldOrderForm: newFieldIds,
        fieldOrderFilter: newFieldIds,
        fieldOrderDetail: newFieldIds,
        groups: [],
        _schema: MigrateFieldgroupToRelationship.buildSchema(newFieldsTyped),
        workspace: scope,
        createdAt: now,
        updatedAt: now,
        trashed: false,
        trashedAt: null,
      })

      // The _schema ref of the mirror field in C points to the source table.
      await tablesCol.updateOne(
        { _id: newTableId },
        {
          $set: {
            [`_schema.${mirrorSlug}`]:
              RelationshipMigration.relationshipSchemaFragment(sourceTable._id),
          },
        },
      )

      // 4. RelationshipDefinition (1:N, source is the "one").
      await systemDb.collection('relationship-definitions').insertOne({
        _id: definitionId,
        name: `${sourceTable.name ?? sourceTable.slug} ↔ ${newTableName}`,
        source: {
          table: { _id: sourceTable._id, slug: sourceTable.slug },
          field: { _id: sourceRelFieldId, slug: sourceRelSlug },
          visible: true,
          label: group.name ?? groupFieldSlug,
        },
        target: {
          table: { _id: newTableId, slug: newTableSlug },
          field: { _id: mirrorFieldId, slug: mirrorSlug },
          visible: true,
          label: sourceTable.name ?? sourceTable.slug,
        },
        onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
        workspace: scope,
        trashed: false,
        trashedAt: null,
        createdAt: now,
        updatedAt: now,
      })

      // 5. Links the relationship field in the source (fields + fieldOrder* + _schema).
      await tablesCol.updateOne(
        { _id: sourceTable._id },
        {
          $addToSet: FieldOrder.fieldRefs(sourceRelFieldId),
          $set: {
            [`_schema.${sourceRelSlug}`]:
              RelationshipMigration.relationshipSchemaFragment(newTableId),
          },
        },
      )

      // 6. Extracts each embedded item into a record in C + link.
      const newCol = dataDb.collection(newTableSlug)
      const linksCol = systemDb.collection('relationship-links')
      let recordsCreated = 0
      let linksCreated = 0
      for (const row of sourceRows) {
        const items = row[groupFieldSlug]
        if (!Array.isArray(items)) continue
        let order = 0
        for (const item of items) {
          const record: RowCollectionDocument = {
            _id: new ObjectId(),
            createdAt: now,
            updatedAt: now,
            status: ROW_STATUS.PUBLISHED,
            trashedAt: null,
          }
          if (row.creator) record.creator = row.creator
          if (item && typeof item === 'object') {
            for (const sub of subFieldSlugByClone) {
              const itemRecord: RowCollectionDocument = { ...item }
              const value = itemRecord[sub.slug]
              if (sub.slug in itemRecord && value !== undefined)
                record[sub.slug] = value
            }
          }
          const inserted = await newCol.insertOne(record)
          recordsCreated++

          await linksCol.updateOne(
            {
              relationshipId: definitionId,
              sourceId: row._id,
              targetId: inserted.insertedId,
            },
            {
              $setOnInsert: {
                relationshipId: definitionId,
                sourceId: row._id,
                targetId: inserted.insertedId,
                order,
                metadata: null,
                workspace: scope,
                createdAt: now,
                updatedAt: now,
              },
            },
            { upsert: true },
          )
          linksCreated++
          order++
        }
      }

      // 7. Count validation (embedded item == record in C == link).
      const okCounts =
        recordsCreated === totalItems && linksCreated === totalItems
      if (!okCounts) {
        logger.failed(
          `Divergência: itens=${totalItems}, registros=${recordsCreated}, links=${linksCreated}. ` +
            `NÃO removendo o grupo da origem. Revise e restaure do backup se necessário.`,
        )
        return
      }

      // 8. (Optional, destructive) removes the group and the embedded data from the source.
      if (args.dropGroup) {
        const remainingGroups = groups.filter(
          (candidate): boolean => candidate.slug !== groupFieldSlug,
        )
        await tablesCol.updateOne(
          { _id: sourceTable._id },
          {
            $set: { groups: remainingGroups },
            $unset: { [`_schema.${groupFieldSlug}`]: '' },
          },
        )
        await sourceCol.updateMany({}, { $unset: { [groupFieldSlug]: '' } })
        logger.item(
          `Grupo "${groupFieldSlug}" e embedded removidos da origem (--drop-group).`,
        )
      }

      let groupNote =
        ' Grupo da origem preservado (use --drop-group para remover).'
      if (args.dropGroup) groupNote = ''
      logger.done(
        `Tabela "${newTableSlug}" criada com ${recordsCreated} registros e ${linksCreated} links (1:N).${groupNote}`,
      )
    } finally {
      await client.close()
    }
  }
}

try {
  await MigrateFieldgroupToRelationship.migrate()
} catch (error) {
  MigrationRunner.reportMigrationFailure(TITLE, error)
}
