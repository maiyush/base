import { OBJECT_ID_REGEX } from '@lowcodejs/shared'
import {
  LOGGER_ACTION_TYPE,
  LOGGER_OBJECT_TYPE,
  AUDIT_TOGGLEABLE_ACTIONS,
  AUDIT_ACTION_TOGGLED_BY,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type {
  LoggerActionScope,
  LoggerAuditCriteria,
} from '#repositories/logger/logger.repository'
import { DateContract } from '#services/date/date.contract'

/**
 * The filters of the Historico screen, as they arrive from the query string. The listing
 * (`/logs/paginated`) and the totals (`/logs/stats`) read the same ones, so the
 * cards count exactly what the table lists.
 */
export type LoggerAuditFilterInput = {
  readonly search?: string
  // CSV of LOGGER_ACTION_TYPE / LOGGER_OBJECT_TYPE.
  readonly actions?: string
  readonly objects?: string
  // CSV of user ids (who did the action).
  readonly user?: string
  // Intervalo ISO sobre `createdAt`.
  readonly 'date-from'?: string
  readonly 'date-to'?: string
}

@Service()
export default class LoggerAuditFilterService {
  constructor(private readonly date: DateContract) {}

  /** CSV from the URL: only the values that exist in the enum, so as not to build an `$in` with junk. */
  private parseEnumList<T extends string>(
    raw: string | undefined,
    allowed: Readonly<Record<string, T>>,
  ): Array<T> {
    if (!raw) return []

    const values: Array<T> = Object.values(allowed)
    return raw
      .split(',')
      .map((token) => token.trim())
      .filter((token): token is T => values.some((value) => value === token))
  }

  /**
   * An action turned off in `/settings` disappears from the listing, including what was already
   * stored. It is a single key (`action`), otherwise the configuration would overwrite the
   * filter chosen on screen.
   */
  private actionScope(
    input: LoggerAuditFilterInput,
    enabled: ReadonlyArray<string>,
  ): LoggerActionScope | null {
    const disabled: Array<string> = AUDIT_TOGGLEABLE_ACTIONS.filter(
      (action) => !enabled.includes(action),
    )
    // A variant without its own key (ARCHIVE) disappears along with the action that turns it on.
    for (const [action, toggle] of Object.entries(AUDIT_ACTION_TOGGLED_BY)) {
      if (toggle && disabled.includes(toggle)) disabled.push(action)
    }
    const requested = this.parseEnumList(
      input.actions,
      LOGGER_ACTION_TYPE,
    ).filter((action) => !disabled.includes(action))

    if (input.actions) return { kind: 'only', actions: requested }
    if (disabled.length > 0) return { kind: 'except', actions: disabled }
    return null
  }

  /**
   * The `LoggerRepository` criterion. `enabledActions` is the
   * Setting `AUDIT_LOG_ACTIONS`, read by the use-case: a disabled action leaves the
   * result, including what was already stored. A CSV value outside the enum and a
   * malformed id are discarded.
   */
  build(
    input: LoggerAuditFilterInput,
    enabledActions: ReadonlyArray<string>,
  ): LoggerAuditCriteria {
    // Filter by who performed the action: CSV of ids; what is not an id leaves.
    const users = (input.user ?? '')
      .split(',')
      .map((token) => token.trim())
      .filter((token) => OBJECT_ID_REGEX.test(token))

    return {
      actions: this.actionScope(input, enabledActions),
      objects: this.parseEnumList(input.objects, LOGGER_OBJECT_TYPE),
      users,
      period: {
        from: this.date.parse(input['date-from']),
        to: this.date.parse(input['date-to']),
      },
      search: input.search,
    }
  }
}
