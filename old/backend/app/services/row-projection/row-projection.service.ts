import type { Merge, Row, RowViewerSignals, Table } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import RowEngagementService from '#services/row-engagement/row-engagement.service'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'

/** A raw record and its table, as the read and the write return it. */
export type RowWithTable = { readonly row: Row; readonly table: Table }

/** Who reads, and from which table: the `TableAccessMiddleware` signals. */
export type RowReader = Merge<
  { readonly table: Table },
  /** Valid only for the route table. */
  RowViewerSignals
>

/** The listing reader, with the field cut the query already applied. */
export type RowListReader = Merge<RowReader, { readonly hidden: Set<string> }>

/**
 * The row as the actor sees it (6.19): masked password, the reader
 * reaction/rating computed values and the visibility cut, including the level
 * below (group item, related row). The row read and write services
 * return the raw record; the use-case projects through here before answering,
 * because it is the one that knows the request actor.
 *
 * A service, not a presenter: the level below reads the target table and the reader
 * permission on it (`RowNestedProjectionService`).
 */
@Service()
export default class RowProjectionService {
  constructor(
    private readonly secrecy: RowSecrecyService,
    private readonly rowEngagement: RowEngagementService,
    private readonly fieldVisibility: FieldVisibilityService,
    private readonly nestedProjection: RowNestedProjectionService,
  ) {}

  /** The detail (`show`, `show-by-slug`, the response of create and edit). */
  async detail(row: Row, reader: RowReader): Promise<Row> {
    this.secrecy.maskRow(row, reader.table)
    // The visitor without a session does not get the e-mail of user refs.
    if (!reader.actorUserId) this.secrecy.stripUserEmails(row, reader.table)

    return this.nestedProjection.projectDetail(
      this.rowEngagement.transform(
        row,
        reader.table.fields,
        reader.actorUserId,
      ),
      {
        table: reader.table,
        userId: reader.actorUserId,
        isOwner: reader.isOwner,
        isAdministrator: reader.isAdministrator,
      },
    )
  }

  /** A listing page, with the same cut that filtered the query. */
  async list(rows: Row[], reader: RowListReader): Promise<Row[]> {
    const data = rows.map((row) => {
      this.secrecy.maskRow(row, reader.table)
      if (!reader.actorUserId) this.secrecy.stripUserEmails(row, reader.table)
      const transformed = this.rowEngagement.transform(
        row,
        reader.table.fields,
        reader.actorUserId,
      )
      return this.fieldVisibility.project(transformed, reader.hidden)
    })

    await this.nestedProjection.projectMany(data, {
      table: reader.table,
      context: 'list',
      userId: reader.actorUserId,
      isOwner: reader.isOwner,
      isAdministrator: reader.isAdministrator,
    })

    return data
  }
}
