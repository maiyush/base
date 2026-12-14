import { describe, expect, it } from 'vitest'

import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { WORKSPACE_NOW, groupOf, seedMember } from '#tests/workspace-fixtures'

import AdministratorWorkspaceMemberListUseCase from './list.use-case'

describe('members > list', () => {
  it('lists the live members with the lean account and the groups', async () => {
    const members = new WorkspaceMemberMemoryRepository({
      groups: [groupOf('group-1')],
      accounts: [
        { _id: 'user-1', name: 'Ana', email: 'ana@x.com', trashed: false },
      ],
    })
    await seedMember(members, {
      workspace: 'workspace-1',
      user: 'user-1',
      groups: ['group-1'],
    })
    const useCase = new AdministratorWorkspaceMemberListUseCase(
      members,
      new I18nService(),
    )

    const result = await useCase.execute({
      locale: 'pt-BR',
      workspaceId: 'workspace-1',
    })

    expect(result.value).toEqual({
      data: [
        expect.objectContaining({
          user: { _id: 'user-1', name: 'Ana', email: 'ana@x.com' },
          groups: [expect.objectContaining({ _id: 'group-1' })],
        }),
      ],
    })
  })

  it('leaves out removed links and accounts gone or in the trash', async () => {
    const members = new WorkspaceMemberMemoryRepository({
      accounts: [
        { _id: 'live', name: 'Viva', email: 'v@x.com', trashed: false },
        { _id: 'removed', name: 'Removida', email: 'r@x.com', trashed: false },
        { _id: 'trashed', name: 'Lixeira', email: 'l@x.com', trashed: true },
      ],
    })
    for (const user of ['live', 'removed', 'trashed', 'gone'])
      await seedMember(members, { workspace: 'workspace-1', user, groups: [] })
    const removed = await members.findOf('workspace-1', 'removed')
    removed?.remove(WORKSPACE_NOW)
    if (removed) await members.save(removed)
    const useCase = new AdministratorWorkspaceMemberListUseCase(
      members,
      new I18nService(),
    )

    const result = await useCase.execute({
      locale: 'pt-BR',
      workspaceId: 'workspace-1',
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.data.map((member) => member.user)).toEqual([
      { _id: 'live', name: 'Viva', email: 'v@x.com' },
    ])
  })
})
