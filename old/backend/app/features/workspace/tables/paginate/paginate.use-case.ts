import { left, right, TABLE_TYPE, OrderParams } from '@lowcodejs/shared'
import type {
  Either,
  Table as Entity,
  OrderParam,
  Merge,
  WorkspaceTablePaginatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ResponseEnvelope } from '#core/response'
import type { Paginated } from '#core/response'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { TablePresenter } from '#features/workspace/tables/tables.presenter'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import PermissionService from '#services/permission/permission.service'

type Response = Either<HTTPException, Paginated<Entity>>
type Payload = Merge<WorkspaceTablePaginatePayload, WithActor>

// Total over the `order-*` the validator accepts: a new parameter there breaks the
// compilation here, instead of becoming a sort the route ignores.
const SORT_PATH = {
  'order-name': 'name',
  'order-link': 'slug',
  'order-created-at': 'createdAt',
  'order-owner': 'owner.name',
} as const satisfies Record<OrderParam<Payload>, string>

@Service()
export default class WorkspaceTablePaginateUseCase {
  constructor(
    private readonly permission: PermissionService,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const trashed = payload.trashed === true

      const sort = OrderParams.toSort(payload, SORT_PATH)
      if (Object.keys(sort).length === 0) sort.createdAt = 'desc'

      // The cut precedes pagination: filtering the page afterwards would make the
      // count promise records the actor cannot see.
      // The rule is `authorize`'s (owner, member, PUBLIC binding, GROUP by
      // intersection), resolved in the service so the CSV uses the same cut.
      let visibleIds = await this.permission.visibleTableIds({
        actorUserId: payload.actor.id,
        userRole: payload.actor.roles[0],
        trashed,
      })

      // The query `_ids` only narrows: the picker asks for the tables it already has
      // chosen, and one the actor does not see stays out.
      if (payload._ids && payload._ids.length > 0) {
        const wanted = new Set(payload._ids)
        visibleIds = visibleIds.filter((id) => wanted.has(id))
      }

      if (visibleIds.length === 0) {
        return right({ meta: ResponseEnvelope.buildMeta(0, payload), data: [] })
      }

      // The same `trashed` as the `countDocuments` below: without it the lookup fell
      // into the default (outside the trash) and `?trashed=true` returned `data: []`
      // with `meta.total` counting the trash.
      const criteria = {
        search: payload.search ?? payload.name,
        type: TABLE_TYPE.TABLE,
        owners: payload.owner,
        ids: visibleIds,
        trashed,
      }
      // The route declared four `order-*` and always sorted by creation
      // date: the payload was built and never reached the query.
      const page = await this.tables.pageMatching({
        criteria,
        sort,
        skip: (payload.page - 1) * payload.perPage,
        limit: payload.perPage,
      })
      // The listing does not deliver the `methods` code: it is a script executed on the
      // server, nobody edits it from a grid, and Fastify's serialization
      // cuts nothing (`openapi/response.ts` documents why).
      // Whoever is going to edit loads the table through `GET /tables/:slug`, which returns
      // the code to whoever can update it.
      const tables = page.map((table) => TablePresenter.listItem(table))

      const total = await this.tables.countMatching(criteria)

      const meta = ResponseEnvelope.buildMeta(total, payload)

      return right({
        meta,
        data: tables,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/tables > paginate][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_PAGINATE_ERROR',
        ),
      )
    }
  }
}
