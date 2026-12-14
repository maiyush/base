import type { User } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { logger } from '#core/logger'
import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { UserFactory } from '#database/factories/user.factory'
import { UserRepository } from '#repositories/user/user.repository'
import DomainEventsService from '#services/domain-events/domain-events.service'
import FieldService from '#services/field/field.service'
import KanbanCommentMentionService from '#services/kanban-comment-mention/kanban-comment-mention.service'
import type { MailJobPayload } from '#services/mail-queue/mail-queue.contract'
import { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import NotificationService from '#services/notification/notification.service'
import RowReaderAudienceService from '#services/row-reader-audience/row-reader-audience.service'
import WorkspaceService from '#services/workspace/workspace.service'
import { fromContainer, provide } from '#tests/di-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'

/**
 * The mention e-mail was built and sent over SMTP inside the request, and a
 * failure was logged and dropped while the user was still marked as
 * notified. It now goes to the e-mail queue, which retries it. Both the
 * e-mail and the in-app notification leave the row write by domain event.
 */
const field = fromContainer<FieldService>(FieldService)

type Mentions = ReturnType<typeof buildMentions>

function buildMentions(options: {
  queued: Array<MailJobPayload>
  notify: () => Promise<[]>
  /** Members of the current workspace; `null` is the installation plane. */
  planeMembers?: string[] | null
  /** Whether the mentioned account reads the table and the card. */
  canRead?: boolean
}): KanbanCommentMentionService {
  const canRead = options.canRead !== false
  let planeMembers: string[] | null = null
  if (options.planeMembers !== undefined) planeMembers = options.planeMembers
  return configureServiceTest({
    service: KanbanCommentMentionService,
    mocks: [
      // A fresh bus per test: the container one is shared by the process.
      provide(
        DomainEventsService,
        configureServiceTest({ service: DomainEventsService }),
      ),
      provide(MailQueueContract, {
        enqueue: async (payload: MailJobPayload): Promise<string> => {
          options.queued.push(payload)
          return 'job'
        },
      }),
      provide(FieldService, field()),
      provide(NotificationService, { notify: options.notify }),
      provide(RowReaderAudienceService, {
        canRead: async (): Promise<boolean> => canRead,
      }),
      provide(UserRepository, {
        listEnabledViews: async (ids: string[]): Promise<User[]> =>
          [
            UserFactory.makeUser({
              _id: 'mencionado',
              email: 'Mencionado@Exemplo.com',
            }),
          ].filter((user) => ids.includes(String(user._id))),
      }),
      provide(WorkspaceService, {
        filterToCurrentPlane: async (ids: string[]): Promise<string[]> => {
          if (!planeMembers) return ids
          const members = planeMembers
          return ids.filter((id) => members.includes(id))
        },
      }),
    ],
  })
}

async function mentionOnce(
  mentions: Mentions,
): ReturnType<Mentions['notifyNewMentions']> {
  mentions.subscribe()
  return mentions.notifyNewMentions({
    table: TableFactory.makeTable({
      groups: [
        {
          slug: 'comentarios',
          name: 'Comentários',
          fields: [
            FieldFactory.makeField({ slug: 'mencoes' }),
            FieldFactory.makeField({ slug: 'mencoes-notificadas' }),
          ],
          _schema: {},
        },
      ],
    }),
    row: makeRow({
      comentarios: [
        makeRow({
          _id: 'item',
          mencoes: ['mencionado'],
          comentario: 'olha isso',
        }),
      ],
    }),
    actorUserId: 'autor',
  })
}

describe('kanban comment mention > e-mail', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('enqueues the mention e-mail instead of sending it inline', async () => {
    const queued: Array<MailJobPayload> = []
    const result = await mentionOnce(
      buildMentions({ queued, notify: async (): Promise<[]> => [] }),
    )

    expect(result.changed).toBe(true)
    expect(queued).toHaveLength(1)
    expect(queued[0]?.to).toEqual(['mencionado@exemplo.com'])
    expect(queued[0]?.template).toBe('notification')
  })

  it('a failed notification insert is logged and the e-mail still goes', async () => {
    const queued: Array<MailJobPayload> = []
    const logged = vi.spyOn(logger, 'error').mockImplementation(() => undefined)

    const result = await mentionOnce(
      buildMentions({
        queued,
        notify: async (): Promise<[]> => {
          throw new Error('notification insert failed')
        },
      }),
    )

    expect(result.changed).toBe(true)
    expect(queued).toHaveLength(1)
    expect(logged).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'row.comment.mentioned' }),
      '[domain-events][subscriber-error]',
    )
  })
})

describe('kanban comment mention > workspace plane', () => {
  it('a mentioned account outside the workspace gets no e-mail and is not marked', async () => {
    const queued: Array<MailJobPayload> = []
    const result = await mentionOnce(
      buildMentions({
        queued,
        notify: async (): Promise<[]> => [],
        planeMembers: ['outro-membro'],
      }),
    )

    expect(result.changed).toBe(false)
    expect(queued).toHaveLength(0)
  })

  it('a mentioned member of the workspace is notified', async () => {
    const queued: Array<MailJobPayload> = []
    const result = await mentionOnce(
      buildMentions({
        queued,
        notify: async (): Promise<[]> => [],
        planeMembers: ['mencionado'],
      }),
    )

    expect(result.changed).toBe(true)
    expect(queued[0]?.to).toEqual(['mencionado@exemplo.com'])
  })
})

describe('kanban comment mention > table readers', () => {
  it('a mentioned member who does not read the table or the card is not notified', async () => {
    const queued: Array<MailJobPayload> = []
    const result = await mentionOnce(
      buildMentions({
        queued,
        notify: async (): Promise<[]> => [],
        canRead: false,
      }),
    )

    expect(result.changed).toBe(false)
    expect(queued).toHaveLength(0)
  })
})
