import { RELATIONSHIP_ON_DELETE, RELATIONSHIP_SIDE } from '@lowcodejs/shared'
import type { RelationshipEndpoint } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { RelationshipDefinition } from '#domain/relationship-definition/relationship-definition.entity'
import { stores } from '#tests/stores-fixtures'

import { RelationshipDefinitionMemoryRepository } from './relationship-definition.memory.repository'
import RelationshipDefinitionMongoRepository from './relationship-definition.mongo.repository'
import type { RelationshipDefinitionRepository } from './relationship-definition.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): RelationshipDefinitionRepository =>
    getInstanceByToken<RelationshipDefinitionRepository>(
      RelationshipDefinitionMongoRepository,
    ),
  memory: (): RelationshipDefinitionRepository =>
    new RelationshipDefinitionMemoryRepository(),
} satisfies Record<string, () => RelationshipDefinitionRepository>

const AT = new Date('2026-10-16T12:00:00Z')
const CUSTOMERS = new ObjectId().toHexString()
const TAGS = new ObjectId().toHexString()
const ORDERS = new ObjectId().toHexString()

function end(tableId: string, slug: string): RelationshipEndpoint {
  return {
    table: { _id: tableId, slug },
    field: { _id: new ObjectId().toHexString(), slug: `campo-${slug}` },
    visible: true,
    label: slug,
  }
}

describe.each(Object.entries(IMPLEMENTATIONS))(
  'RelationshipDefinitionRepository (%s)',
  (_name, make) => {
    let definitions: RelationshipDefinitionRepository

    beforeEach(async () => {
      await stores.relationshipDefinitions.collection().deleteMany({})
      definitions = make()
    })

    async function seed(
      source = end(CUSTOMERS, 'clientes'),
      target = end(TAGS, 'tags'),
    ): Promise<RelationshipDefinition> {
      const definition = RelationshipDefinition.create({
        id: definitions.nextId(),
        source,
        target,
        onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
        createdAt: AT,
      })
      await definitions.create(definition)
      return definition
    }

    it('create answers the stored document, and findActiveById the same state', async () => {
      const source = end(CUSTOMERS, 'clientes')
      const target = end(TAGS, 'tags')
      const definition = RelationshipDefinition.create({
        id: definitions.nextId(),
        source,
        target,
        onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
        createdAt: AT,
      })

      const stored = await definitions.create(definition)
      const found = await definitions.findActiveById(definition.id)

      expect(stored).toMatchObject({
        _id: definition.id,
        name: 'clientes ↔ tags',
        source,
        target,
        onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
        trashed: false,
      })
      expect(found?.snapshot()).toMatchObject({
        id: definition.id,
        name: 'clientes ↔ tags',
        source,
        target,
        trashed: false,
        trashedAt: null,
      })
    })

    it('define composes a definition with a fresh id', async () => {
      const stored = await definitions.define({
        name: 'Etiquetas',
        source: end(CUSTOMERS, 'clientes'),
        target: end(TAGS, 'tags'),
        onDelete: RELATIONSHIP_ON_DELETE.RESTRICT,
        createdAt: AT,
      })

      expect(await definitions.findActiveDocument(stored._id)).toMatchObject({
        name: 'Etiquetas',
      })
    })

    it('save writes the edit and answers the stored document', async () => {
      const definition = await seed()
      const orders = end(ORDERS, 'pedidos')
      definition.reconnect(
        {
          name: 'Novo',
          target: orders,
          onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
        },
        'clientes',
      )

      const saved = await definitions.save(definition)

      expect(saved).toMatchObject({
        _id: definition.id,
        name: 'Novo',
        target: orders,
        onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
      })
      expect(await definitions.findActiveDocument(definition.id)).toMatchObject(
        { name: 'Novo', target: orders },
      )
    })

    it('save answers null for a definition that is not stored', async () => {
      const definition = RelationshipDefinition.create({
        id: definitions.nextId(),
        source: end(CUSTOMERS, 'clientes'),
        target: end(TAGS, 'tags'),
        onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
        createdAt: AT,
      })

      expect(await definitions.save(definition)).toBeNull()
    })

    it('finds the live definition of a source field', async () => {
      const source = end(CUSTOMERS, 'clientes')
      const definition = await seed(source)

      expect(
        (await definitions.findActiveBySourceField(source.field._id))?._id,
      ).toBe(definition.id)
      expect(
        await definitions.findActiveBySourceField(new ObjectId().toHexString()),
      ).toBeNull()
    })

    it('lists and counts the live definitions touching a table', async () => {
      const first = await seed()
      const second = await seed(end(ORDERS, 'pedidos'), end(CUSTOMERS, 'c'))
      await seed(end(ORDERS, 'pedidos'), end(TAGS, 'tags'))

      const touching = await definitions.listTouchingTable(CUSTOMERS)

      expect(touching.map((item) => item._id).sort()).toEqual(
        [first.id, second.id].sort(),
      )
      expect(await definitions.hasTouchingTable(CUSTOMERS)).toBe(true)
      expect(
        await definitions.hasTouchingTable(new ObjectId().toHexString()),
      ).toBe(false)
    })

    it('leaves the trash out of every read', async () => {
      const definition = await seed()

      await definitions.trash(definition.id, AT)

      expect(await definitions.findActiveById(definition.id)).toBeNull()
      expect(await definitions.findActiveDocument(definition.id)).toBeNull()
      expect(await definitions.listActive()).toEqual([])
      expect(await definitions.hasTouchingTable(CUSTOMERS)).toBe(false)
    })

    it('removes the definition for good, trash and reads alike', async () => {
      const definition = await seed()

      await definitions.delete(definition.id)

      expect(await definitions.findActiveById(definition.id)).toBeNull()
      expect(await definitions.listActive()).toEqual([])
      expect(
        await stores.relationshipDefinitions.collection().countDocuments({}),
      ).toBe(0)
    })

    it('rewrites the ends and the policy', async () => {
      const definition = await seed()
      const source = { ...end(CUSTOMERS, 'clientes'), label: 'Rotulo' }
      const target = { ...end(TAGS, 'tags'), visible: false }

      await definitions.configureEnds(definition.id, {
        onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
        source,
        target,
      })

      expect(await definitions.findActiveDocument(definition.id)).toMatchObject(
        { onDelete: RELATIONSHIP_ON_DELETE.CASCADE, source, target },
      )
    })

    it('repoints the table slug on the given side only', async () => {
      const live = await seed()

      await definitions.repointTableSlug(
        RELATIONSHIP_SIDE.SOURCE,
        CUSTOMERS,
        'clientes-novo',
      )
      await definitions.repointTableSlug(
        RELATIONSHIP_SIDE.TARGET,
        CUSTOMERS,
        'nada',
      )

      expect(
        (await definitions.findActiveDocument(live.id))?.source.table.slug,
      ).toBe('clientes-novo')
      expect(
        (await definitions.findActiveDocument(live.id))?.target.table.slug,
      ).toBe('tags')
    })
  },
)
