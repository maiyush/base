import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { UserMetadataGroup } from '#domain/user-metadata-group/user-metadata-group.entity'
import { stores } from '#tests/stores-fixtures'

import { UserMetadataGroupMemoryRepository } from './user-metadata-group.memory.repository'
import UserMetadataGroupMongoRepository from './user-metadata-group.mongo.repository'
import type { UserMetadataGroupRepository } from './user-metadata-group.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): UserMetadataGroupRepository =>
    getInstanceByToken<UserMetadataGroupRepository>(
      UserMetadataGroupMongoRepository,
    ),
  memory: (): UserMetadataGroupRepository =>
    new UserMetadataGroupMemoryRepository(),
} satisfies Record<string, () => UserMetadataGroupRepository>

describe.each(Object.entries(IMPLEMENTATIONS))(
  'UserMetadataGroupRepository (%s)',
  (_name, make) => {
    let groups: UserMetadataGroupRepository

    beforeEach(async () => {
      await stores.userMetadataGroups.collection().deleteMany({})
      groups = make()
    })

    async function seed(
      name: string,
      slug: string,
      order = 0,
    ): Promise<UserMetadataGroup> {
      const group = UserMetadataGroup.create({
        id: groups.nextId(),
        name,
        slug,
        order,
      })
      await groups.create(group)
      return group
    }

    it('create then findActiveById returns the same state, fields included', async () => {
      const group = await seed('Dados funcionais', 'dados-funcionais', 2)
      group.addField({
        slug: 'cpf',
        name: 'CPF',
        type: FIELD_TYPE.TEXT_SHORT,
        format: FIELD_FORMAT.CPF,
        required: true,
        permissions: { selfEdit: true },
      })
      await groups.save(group)

      const found = await groups.findActiveById(group.id)

      expect(found?.snapshot()).toMatchObject({
        id: group.id,
        slug: 'dados-funcionais',
        name: 'Dados funcionais',
        order: 2,
        active: true,
        trashed: false,
      })
      expect(found?.fields).toEqual([
        {
          slug: 'cpf',
          name: 'CPF',
          type: FIELD_TYPE.TEXT_SHORT,
          required: true,
          multiple: false,
          format: FIELD_FORMAT.CPF,
          validations: [],
          dropdown: [],
          category: [],
          widthInForm: 50,
          permissions: { selfEdit: true, visibleInList: false },
        },
      ])
    })

    it('lists the live groups by position, then name', async () => {
      await seed('Zeta', 'zeta', 0)
      await seed('Beta', 'beta', 1)
      await seed('Alfa', 'alfa', 1)

      const listed = await groups.listActive()

      expect(listed.map((group) => group.slug)).toEqual([
        'zeta',
        'alfa',
        'beta',
      ])
    })

    it('leaves the trashed group out of every read', async () => {
      const group = await seed('RH', 'rh')
      group.sendToTrash(new Date('2026-10-26T12:00:00Z'))
      await groups.save(group)

      expect(await groups.findActiveById(group.id)).toBeNull()
      expect(await groups.listActive()).toEqual([])
      expect(await groups.slugTaken('rh')).toBe(false)
    })

    it('answers slugTaken, except for the group itself', async () => {
      const group = await seed('RH', 'rh')

      expect(await groups.slugTaken('rh')).toBe(true)
      expect(await groups.slugTaken('rh', group.id)).toBe(false)
      expect(await groups.slugTaken('ti')).toBe(false)
    })
  },
)
