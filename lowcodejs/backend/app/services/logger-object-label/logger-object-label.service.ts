import { OBJECT_ID_REGEX } from '@lowcodejs/shared'
import { LOGGER_OBJECT_TYPE, TitleFields } from '@lowcodejs/shared'
import type { Logger, Table } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { MenuRepository } from '#repositories/menu/menu.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import FieldService from '#services/field/field.service'
import LoggerRowAuditService from '#services/logger-row-audit/logger-row-audit.service'
import RowService from '#services/row/row.service'

/** The minimum of a log to label the object it cites. */
export type LabelableLog = Pick<Logger, '_id' | 'object' | 'object_id' | 'url'>

/** The ids of each type, and the label that came back for each one. */
type NameLookup = (ids: string[]) => Promise<Map<string, string>>

/** The type of object a log cites. */
type LoggerObject = NonNullable<Logger['object']>

/**
 * The readable label of the object cited by each history log: table name,
 * record title, menu, user and group name. The "ID do objeto"
 * appeared raw on screen — an ObjectId nobody reads.
 *
 * In batch: one query per object type (and per table, in the case of a record),
 * never one per log. No contract: it does no I/O of its own, it only composes the facades
 * of each type.
 */
@Service()
export default class LoggerObjectLabelService {
  constructor(
    private readonly tables: TableRepository,
    private readonly rowAudit: LoggerRowAuditService,
    private readonly row: RowService,
    private readonly field: FieldService,
    private readonly menus: MenuRepository,
    private readonly users: UserRepository,
    private readonly userGroups: UserGroupRepository,
  ) {}

  private byName<T extends { _id: string; name: string }>(
    items: T[],
  ): Map<string, string> {
    return new Map(items.map((item) => [item._id, item.name]))
  }

  /**
   * Who labels each type by name. A batch (`a,b,+3`) does not get here: an
   * `object_id` with a comma does not belong to a single object.
   */
  private readonly NAME_LOOKUP: Partial<Record<LoggerObject, NameLookup>> = {
    [LOGGER_OBJECT_TYPE.MENU]: async (ids) =>
      this.byName(await this.menus.findManyByIds(ids)),
    [LOGGER_OBJECT_TYPE.USER]: async (ids) =>
      this.byName(await this.users.listActiveViews(ids)),
    [LOGGER_OBJECT_TYPE.USER_GROUP]: async (ids) =>
      this.byName(await this.userGroups.findManyByIds(ids)),
  }

  /** Table: the log stores sometimes the `_id`, sometimes the `slug` (the route one). */
  private async tableLabels(refs: string[]): Promise<Map<string, string>> {
    const labels = new Map<string, string>()
    for (const table of await this.tables.findManyByRefs(refs)) {
      labels.set(table._id, table.name)
      labels.set(table.slug, table.name)
    }
    return labels
  }

  /**
   * Record: the title, through the same field the card and the notification use
   * (`TitleFields.of`). Grouped by table — the log one comes from the URL. A table that
   * does not open (deleted, driver down) does not bring down the history: it stays without a label.
   */
  private async rowLabels(logs: LabelableLog[]): Promise<Map<string, string>> {
    const idsBySlug = new Map<string, Set<string>>()
    for (const log of logs) {
      const slug = this.rowAudit.tableSlugFromRowUrl(log.url)
      if (!slug || !log.object_id) continue
      const ids = idsBySlug.get(slug) ?? new Set<string>()
      ids.add(log.object_id)
      idsBySlug.set(slug, ids)
    }
    if (idsBySlug.size === 0) return new Map()

    const tables = await this.tables.findManyByRefs([...idsBySlug.keys()])
    const tableBySlug = new Map<string, Table>(
      tables.map((table) => [table.slug, table]),
    )

    const labels = new Map<string, string>()
    for (const [slug, ids] of idsBySlug) {
      const table = tableBySlug.get(slug)
      if (!table) continue
      const titleField = TitleFields.of(table)
      if (!titleField) continue

      try {
        const rows = await this.row.findManyByIds(table, [...ids])
        for (const row of rows) {
          const title = this.field.readString(row[titleField.slug]).trim()
          if (title) labels.set(`${slug}:${row._id}`, title)
        }
      } catch (error) {
        logger.error(
          { err: error },
          '[logger-object-label] registro sem rotulo:',
        )
      }
    }
    return labels
  }

  /**
   * Log `_id` -> label. A log without a label (unnamed type, batch with several
   * ids, object that no longer exists) stays out of the map.
   */
  async labels(logs: LabelableLog[]): Promise<Map<string, string>> {
    const single = logs.filter(
      (log) => log.object && log.object_id && !log.object_id.includes(','),
    )

    const idsByType = new Map<LoggerObject, Set<string>>()
    for (const log of single) {
      if (!log.object || !log.object_id) continue
      const ids = idsByType.get(log.object) ?? new Set<string>()
      ids.add(log.object_id)
      idsByType.set(log.object, ids)
    }

    const byType = new Map<LoggerObject, Map<string, string>>()
    for (const [type, ids] of idsByType) {
      const valid = [...ids].filter((id) => OBJECT_ID_REGEX.test(id))
      const lookup = this.NAME_LOOKUP[type]
      if (lookup && valid.length > 0) byType.set(type, await lookup(valid))
    }

    const tableRefs = idsByType.get(LOGGER_OBJECT_TYPE.TABLE)
    if (tableRefs) {
      byType.set(
        LOGGER_OBJECT_TYPE.TABLE,
        await this.tableLabels([...tableRefs]),
      )
    }

    const rows = single.filter((log) => log.object === LOGGER_OBJECT_TYPE.ROW)
    const rowLabels = await this.rowLabels(rows)

    const result = new Map<string, string>()
    for (const log of single) {
      if (!log.object || !log.object_id) continue

      let label: string | undefined
      if (log.object === LOGGER_OBJECT_TYPE.ROW) {
        const slug = this.rowAudit.tableSlugFromRowUrl(log.url)
        if (slug) label = rowLabels.get(`${slug}:${log.object_id}`)
      }
      if (log.object !== LOGGER_OBJECT_TYPE.ROW) {
        const known = byType.get(log.object)
        label = known?.get(log.object_id)
        // A type we label by name, valid id, and nothing came back: the object
        // was deleted after the log. The raw ObjectId told the reader nothing.
        if (
          !label &&
          known &&
          log.object !== LOGGER_OBJECT_TYPE.TABLE &&
          OBJECT_ID_REGEX.test(log.object_id)
        ) {
          label = 'Excluído'
        }
      }
      if (label) result.set(log._id, label)
    }
    return result
  }
}
