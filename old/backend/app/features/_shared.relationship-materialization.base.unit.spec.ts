import { right, RELATIONSHIP_ON_DELETE } from '@lowcodejs/shared'
import type {
  Either,
  Field,
  FieldConfigurationRelationship,
  RelationshipDefinition,
  Table,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { FieldRepository } from '#repositories/field/field.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { DateContract } from '#services/date/date.contract'
import PermissionService from '#services/permission/permission.service'
import SlugService from '#services/slug/slug.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'
import { provide } from '#tests/di-fixtures'

import { RelationshipMaterializationUseCase } from './_shared.relationship-materialization.base'

/**
 * 1.35: the materialization writes both ends without a transaction (decision #20) and the
 * failure of the **second** left an orphan field:
 *
 * - `materialize`: the target table `attachField` writes the mirror field to the
 *   table and only then rebuilds the model. If the build fails (Postgres DDL,
 *   for example), the undo deleted the field but the target table kept
 *   pointing to it;
 * - `bindDefinition`: binds the source end, then the target. If the second
 *   write fails, the first stayed stuck to a definition the caller
 *   discards.
 */

/** The base with its operations public, as the use-cases that extend it call them. */
@Service()
class MaterializationProbe extends RelationshipMaterializationUseCase {
  constructor(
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

  run = {
    materialize: (
      params: Parameters<RelationshipMaterializationUseCase['materialize']>[0],
    ): ReturnType<RelationshipMaterializationUseCase['materialize']> =>
      this.materialize(params),
    bindDefinition: (
      params: Parameters<
        RelationshipMaterializationUseCase['bindDefinition']
      >[0],
    ): ReturnType<RelationshipMaterializationUseCase['bindDefinition']> =>
      this.bindDefinition(params),
  }
}

const SOURCE_TABLE = TableFactory.makeTable({
  _id: 'table-source',
  slug: 'origem',
})
const TARGET_TABLE = TableFactory.makeTable({
  _id: 'table-target',
  slug: 'alvo',
})

const ORIGINAL_RELATIONSHIP: FieldConfigurationRelationship = {
  table: { _id: TARGET_TABLE._id, slug: TARGET_TABLE.slug },
  field: { _id: 'label', slug: 'nome' },
  order: 'asc',
}

type Recorder = {
  setRelationship: Array<{
    fieldId: string
    config: FieldConfigurationRelationship | null | undefined
  }>
}

function build(options: {
  tables: Table[]
  attachFails?: boolean
  failSetRelationshipOn?: string
}): { service: MaterializationProbe; recorder: Recorder } {
  const recorder: Recorder = { setRelationship: [] }
  const mirror = FieldFactory.makeRelationshipField(ORIGINAL_RELATIONSHIP, {
    _id: 'mirror-field',
    slug: 'espelho',
  })

  const service = configureServiceTest({
    service: MaterializationProbe,
    mocks: [
      provide(UnitOfWork, new MemoryUnitOfWork()),
      provide(TableRepository, {
        activeDetail: async (id: string): Promise<Table | null> =>
          options.tables.find((table) => table._id === id) ?? null,
        activeDetailBySlug: async (slug: string): Promise<Table | null> =>
          options.tables.find((table) => table.slug === slug) ?? null,
        attachField: async (): Promise<Table | null> => {
          if (options.attachFails) throw new Error('build do model falhou')
          return null
        },
        detail: async (): Promise<null> => null,
      }),
      provide(SlugService, {
        resolve: (): { slug: string } => ({ slug: 'espelho' }),
      }),
      provide(RowRepository, {
        sync: async (): Promise<void> => undefined,
      }),
      provide(FieldRepository, {
        open: async (): Promise<Field> => mirror,
        setRelationship: async (
          fieldId: string,
          config: FieldConfigurationRelationship | null | undefined,
        ): Promise<void> => {
          if (
            options.failSetRelationshipOn === fieldId &&
            config?.relationshipId
          )
            throw new Error('escrita da segunda ponta falhou')
          recorder.setRelationship.push({ fieldId, config })
        },
      }),
      provide(PermissionService, {
        accessToTableId: async (): Promise<Either<never, true>> => right(true),
      }),
      provide(RelationshipDefinitionRepository, {
        findActiveBySourceField: async (): Promise<null> => null,
        define: async (): Promise<{ _id: string }> => ({ _id: 'definition' }),
      }),
      provide(TableLifecycleService, {
        ensurePivot: async (): Promise<void> => undefined,
      }),
      provide(DateContract, { now: (): Date => new Date() }),
    ],
  })

  return { service, recorder }
}

describe('RelationshipMaterializationUseCase', () => {
  // The rollback of what was written before is the transaction's, proven by
  // the e2e specs: here the failure has to reach it, not be swallowed.
  it('materialize: the failure to attach the mirror goes up to the transaction', async () => {
    const sourceField = FieldFactory.makeRelationshipField(
      ORIGINAL_RELATIONSHIP,
      {
        _id: 'source-field',
      },
    )
    const { service } = build({
      tables: [SOURCE_TABLE, TARGET_TABLE],
      attachFails: true,
    })

    await expect(
      service.run.materialize({
        sourceField,
        sourceTable: SOURCE_TABLE,
        onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
        mirrorMultiple: false,
        mirrorVisible: false,
        actorUserId: 'actor',
      }),
    ).rejects.toThrow('build do model falhou')
  })

  it('bindDefinition: the failure on the second end goes up after the first', async () => {
    const sourceField = FieldFactory.makeRelationshipField(
      ORIGINAL_RELATIONSHIP,
      {
        _id: 'source-field',
      },
    )
    const targetRelationship: FieldConfigurationRelationship = {
      table: { _id: SOURCE_TABLE._id, slug: SOURCE_TABLE.slug },
      field: { _id: 'label', slug: 'nome' },
      order: 'asc',
    }
    const targetField = FieldFactory.makeRelationshipField(targetRelationship, {
      _id: 'target-field',
    })
    const definition: RelationshipDefinition = {
      _id: 'definition',
      name: 'origem ↔ alvo',
      source: {
        table: { _id: SOURCE_TABLE._id, slug: SOURCE_TABLE.slug },
        field: { _id: sourceField._id, slug: sourceField.slug },
        visible: true,
        label: 'origem',
      },
      target: {
        table: { _id: TARGET_TABLE._id, slug: TARGET_TABLE.slug },
        field: { _id: targetField._id, slug: targetField.slug },
        visible: true,
        label: 'alvo',
      },
      onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
      createdAt: new Date(),
      updatedAt: null,
      trashedAt: null,
      trashed: false,
    }
    const { service, recorder } = build({
      tables: [
        { ...SOURCE_TABLE, fields: [sourceField] },
        { ...TARGET_TABLE, fields: [targetField] },
      ],
      failSetRelationshipOn: 'target-field',
    })

    await expect(
      service.run.bindDefinition({
        definition,
        routeTableSlug: SOURCE_TABLE.slug,
        actorUserId: 'actor',
      }),
    ).rejects.toThrow('escrita da segunda ponta falhou')

    expect(recorder.setRelationship.map((write) => write.fieldId)).toEqual([
      'source-field',
    ])
  })
})
