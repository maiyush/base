import { text } from 'node:stream/consumers'

import { FIELD_TYPE, ROLE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { GroupFactory } from '#database/factories/group.factory'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import CsvExportService from '#services/csv-export/csv-export.service'
import { DateFake } from '#services/date/date.fake'
import SlugService from '#services/slug/slug.service'
import { provide } from '#tests/di-fixtures'
import {
  seedTrashedUser,
  seedUser,
  USER_NOW,
  userMocks,
} from '#tests/user-fixtures'
import {
  makeMetadataField,
  makeMetadataGroup,
} from '#tests/user-metadata-group-fixtures'

import AdministratorUserExportCsvUseCase from './export-csv.use-case'

describe('users > export-csv', () => {
  it('writes one row per live account, with the role in portuguese', async () => {
    const users = new UserMemoryRepository({
      groups: [
        GroupFactory.makeGroup({
          _id: 'group-admin',
          name: 'Administrator',
          slug: 'administrator',
        }),
      ],
    })
    await seedUser(users, { name: 'Ana', group: 'group-admin' })
    await seedTrashedUser(users, { name: 'Bia' })
    const date = new DateFake(USER_NOW)
    const useCase = configureServiceTest({
      service: AdministratorUserExportCsvUseCase,
      mocks: [
        ...userMocks(users),
        provide(
          CsvExportService,
          new CsvExportService(new SlugService(date), date),
        ),
      ],
    })

    const result = await useCase.execute({ locale: 'pt-BR' })

    expect(result.isRight()).toBe(true)
    if (result.isRight()) {
      const csv = await text(result.value)
      expect(csv).toContain('Ana')
      expect(csv).not.toContain('Bia')
      expect(csv).not.toContain('hash:')
      expect(csv).not.toContain(ROLE.ADMINISTRATOR)
    }
  })

  it('adds one column per metadata field, with the dropdown label', async () => {
    const users = new UserMemoryRepository()
    await seedUser(users, {
      name: 'Ana',
      metadata: { dados: { cpf: '529.982.247-25', setor: ['ti'], x: 'fora' } },
    })
    const date = new DateFake(USER_NOW)
    const useCase = configureServiceTest({
      service: AdministratorUserExportCsvUseCase,
      mocks: [
        ...userMocks(users),
        provide(UserMetadataGroupRepository, {
          listActiveView: () =>
            Promise.resolve([
              makeMetadataGroup({
                slug: 'dados',
                name: 'Dados funcionais',
                fields: [
                  makeMetadataField({ slug: 'cpf', name: 'CPF' }),
                  makeMetadataField({
                    slug: 'setor',
                    name: 'Setor',
                    type: FIELD_TYPE.DROPDOWN,
                    dropdown: [{ id: 'ti', label: 'Tecnologia' }],
                  }),
                ],
              }),
            ]),
        }),
        provide(
          CsvExportService,
          new CsvExportService(new SlugService(date), date),
        ),
      ],
    })

    const result = await useCase.execute({ locale: 'pt-BR' })

    expect(result.isRight()).toBe(true)
    if (result.isRight()) {
      const csv = await text(result.value)
      expect(csv).toContain('Dados funcionais - CPF')
      expect(csv).toContain('Dados funcionais - Setor')
      expect(csv).toContain('529.982.247-25')
      expect(csv).toContain('Tecnologia')
      expect(csv).not.toContain('fora')
    }
  })
})
