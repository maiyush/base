import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import LoadExtensionsHookService from '#hooks/load-extensions/load-extensions.service'
import { ExtensionContract } from '#services/extension/extension.contract'
import ExtensionTableCleanupService from '#services/extension-table-cleanup/extension-table-cleanup.service'
import ForumNotificationService from '#services/forum-notification/forum-notification.service'
import KanbanCommentMentionService from '#services/kanban-comment-mention/kanban-comment-mention.service'
import RowMemberNotificationService from '#services/row-member-notification/row-member-notification.service'
import { TemplateContract } from '#services/template/template.contract'
import { provide } from '#tests/di-fixtures'

/**
 * `onReady`: the core subscriptions listen before the first request, and a
 * broken extension registry must not take the server down with it.
 */
describe('load-extensions hook', () => {
  const build = (
    load: () => Promise<void>,
  ): { calls: string[]; hook: LoadExtensionsHookService } => {
    const calls: string[] = []
    const subscriber = (name: string): { subscribe: () => void } => ({
      subscribe: (): void => {
        calls.push(name)
      },
    })
    const hook = configureServiceTest({
      service: LoadExtensionsHookService,
      mocks: [
        provide(ExtensionContract, {
          load: async (): Promise<void> => {
            calls.push('load')
            await load()
          },
          boot: async (): Promise<void> => {
            calls.push('boot')
          },
        }),
        provide(ExtensionTableCleanupService, subscriber('table-cleanup')),
        provide(ForumNotificationService, subscriber('forum')),
        provide(RowMemberNotificationService, subscriber('row-member')),
        provide(KanbanCommentMentionService, subscriber('kanban')),
        provide(TemplateContract, {
          load: async (): Promise<void> => undefined,
        }),
      ],
    })
    return { calls, hook }
  }

  it('subscribes the core listeners, then loads and boots the extensions', async () => {
    const { calls, hook } = build(async () => undefined)

    await hook.handle()

    expect(calls).toEqual([
      'table-cleanup',
      'forum',
      'row-member',
      'kanban',
      'load',
      'boot',
    ])
  })

  it('keeps the server up and the core listeners on when the registry fails', async () => {
    const { calls, hook } = build(async () => {
      throw new Error('registry scan failed')
    })

    await expect(hook.handle()).resolves.toBeUndefined()
    expect(calls).toEqual([
      'table-cleanup',
      'forum',
      'row-member',
      'kanban',
      'load',
    ])
  })
})
