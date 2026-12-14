import { OrderParams } from '@lowcodejs/shared'
import type {
  Actor,
  OrderParam,
  BpmProcessListPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import { logger } from '#core/logger'
import { ResponseEnvelope } from '#core/response'
import type { Paginated } from '#core/response'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { PublishedBpmProcess } from '#extensions/core/tools/bpm-modeler/bpm-process.types'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import type { BpmProcessListCriteria } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import I18nService from '#services/i18n/i18n.service'
import SearchService from '#services/search/search.service'

const SORT_PATH = {
  'order-title': 'title',
  'order-created-at': 'createdAt',
} as const satisfies Record<OrderParam<BpmProcessListPayload>, string>

type Response = Either<HTTPException, Paginated<PublishedBpmProcess>>

@Service()
export default class BpmModelerProcessListUseCase {
  constructor(
    private readonly search: SearchService,
    private readonly processes: BpmProcessRepository,
    private readonly i18n: I18nService,
  ) {}

  /** The title pattern, normalized; none without a search. */
  private searchPattern(search: string | undefined): string | undefined {
    if (!search) return undefined
    return this.search.normalize(search)
  }

  async execute(
    actor: Actor,
    payload: BpmProcessListPayload,
  ): Promise<Response> {
    const t = this.i18n.translator(actor.locale)
    try {
      const sort = OrderParams.toSort(payload, SORT_PATH)
      if (Object.keys(sort).length === 0) sort.createdAt = 'desc'

      // A process belongs to its owner: without the filter, anyone with the capability
      // listed, read, edited and applied someone else's process.
      const criteria: BpmProcessListCriteria = {
        owner: actor.id,
        trashed: payload.trashed === true,
        search: this.searchPattern(payload.search),
      }
      const [processes, total] = await Promise.all([
        this.processes.pageMatching({
          ...criteria,
          sort,
          skip: (payload.page - 1) * payload.perPage,
          limit: payload.perPage,
        }),
        this.processes.countMatching(criteria),
      ])

      // The listing does not load the XML: nobody reads it in a grid, and a large
      // diagram multiplied by 50 rows is the whole response.
      const data: PublishedBpmProcess[] = processes.map((process) => ({
        ...process,
        xml: '',
      }))

      return right({ meta: ResponseEnvelope.buildMeta(total, payload), data })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[bpm-modeler > list][error]')
      return left(
        HTTPException.InternalServerError(
          t('ext_core.bpm_process_list_error'),
          'BPM_PROCESS_LIST_ERROR',
        ),
      )
    }
  }
}
