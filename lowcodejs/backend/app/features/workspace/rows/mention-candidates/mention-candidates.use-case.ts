import { left, right } from '@lowcodejs/shared'
import type { Either } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ResponseEnvelope } from '#core/response'
import type { PaginationMeta } from '#core/response'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { rowShowException } from '#features/_shared.row-detail'
import type { UserLookupItem } from '#features/_shared.user-lookup'
import { rowSignals } from '#features/workspace/_shared.row-signals'
import type { WorkspaceRowMentionCandidatesPayload } from '#features/workspace/rows/rows.validator'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import RowDetailService from '#services/row-detail/row-detail.service'
import RowReaderAudienceService from '#services/row-reader-audience/row-reader-audience.service'
import WorkspaceService from '#services/workspace/workspace.service'

export type MentionCandidatesPage = {
  data: Array<UserLookupItem>
  meta: PaginationMeta
}

type Response = Either<HTTPException, MentionCandidatesPage>

/**
 * Whom the `@` of the card comment may mention: the active members of the
 * workspace who read the table and this row (VIEW_ROW and the row guard), the
 * same rule as the notification. `GET /users/lookup` listed the whole
 * workspace, and the picker offered whom the notification later dropped.
 * Only `_id` and `name`, like the lookup.
 */
@Service()
export default class WorkspaceRowMentionCandidatesUseCase {
  /**
   * How many members, in search order, go through the read rule. Each costs an
   * `authorize` and the row guard; the picker shows 10 at a time, and whoever
   * does not show up is found by typing more of the name.
   */
  static readonly SCAN_LIMIT = 200

  constructor(
    private readonly rowDetail: RowDetailService,
    private readonly workspace: WorkspaceService,
    private readonly users: UserRepository,
    private readonly audience: RowReaderAudienceService,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: WorkspaceRowMentionCandidatesPayload,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const shown = await this.rowDetail.show(rowSignals(payload))
      if (shown.isLeft()) return left(rowShowException(t, shown.value))
      const { row, table } = shown.value

      const memberIds = await this.workspace.currentPlaneMemberIds()
      if (!memberIds || memberIds.length === 0)
        return right({ data: [], meta: ResponseEnvelope.buildMeta(0, payload) })

      const found = await this.users.pageLookup({
        memberIds,
        search: payload.search,
        skip: 0,
        limit: WorkspaceRowMentionCandidatesUseCase.SCAN_LIMIT,
      })
      const views = await this.users.listEnabledViews(
        found.map((user) => String(user._id)),
      )

      const readers: UserLookupItem[] = []
      for (const user of found) {
        const view = views.find((one) => String(one._id) === String(user._id))
        if (!view) continue
        if (!(await this.audience.canRead(view, table, row))) continue
        readers.push({ _id: String(user._id), name: user.name })
      }

      const start = (payload.page - 1) * payload.perPage
      return right({
        data: readers.slice(start, start + payload.perPage),
        meta: ResponseEnvelope.buildMeta(readers.length, payload),
      })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[workspace/rows > mention-candidates][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_MENTION_CANDIDATES_ERROR',
        ),
      )
    }
  }
}
