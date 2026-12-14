import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ExtensionContract } from '#services/extension/extension.contract'
import ExtensionTableCleanupService from '#services/extension-table-cleanup/extension-table-cleanup.service'
import ForumNotificationService from '#services/forum-notification/forum-notification.service'
import KanbanCommentMentionService from '#services/kanban-comment-mention/kanban-comment-mention.service'
import RowMemberNotificationService from '#services/row-member-notification/row-member-notification.service'
import { TemplateContract } from '#services/template/template.contract'

import { LoadExtensionsHookContract } from './load-extensions.contract'

@Service()
export default class LoadExtensionsHookService implements LoadExtensionsHookContract {
  constructor(
    private readonly loader: ExtensionContract,
    private readonly tableCleanup: ExtensionTableCleanupService,
    private readonly forumNotification: ForumNotificationService,
    private readonly rowMemberNotification: RowMemberNotificationService,
    private readonly kanbanCommentMention: KanbanCommentMentionService,
    private readonly templates: TemplateContract,
  ) {}

  async handle(): Promise<void> {
    // A core subscription, and not an extension's: the per-table scope belongs to every
    // extension. It stays outside the loader `try` — a scan failure cannot leave
    // the id of a deleted table behind.
    this.tableCleanup.subscribe()
    // Core subscriptions too: the notifications leave the write by event
    // (backend.md §4.12), so they must be listening before the first request.
    this.forumNotification.subscribe()
    this.rowMemberNotification.subscribe()
    this.kanbanCommentMention.subscribe()

    // The template catalog is read from disk like the extension one, in the
    // same boot hook; an invalid template is only a log, and the first read
    // loads it by itself if this step fails.
    try {
      await this.templates.load()
    } catch (error) {
      logger.error({ err: error }, '[Templates] Failed to load on onReady:')
    }

    try {
      await this.loader.load()

      // Guard registration, event subscription and provider publishing. It runs
      // here and not in `bin/server.ts` to hold in every process that starts the
      // kernel — the e2e suite included.
      await this.loader.boot()
    } catch (error) {
      logger.error(
        { err: error },
        '[Extensions] Falha ao carregar registry no onReady:',
      )
    }
  }
}
