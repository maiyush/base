import type { Merge, Table as TableRecord, User } from '@lowcodejs/shared'

import { Table } from '#domain/table/table.entity'

/** The owner as a visitor without a session sees it: no e-mail. */
export type TableOwnerView = Omit<User, 'email'>

export type TableShowView = Merge<
  Omit<TableRecord, 'owner'>,
  { owner: TableOwnerView }
>

/** Table read models → the response shapes of the table actions. */
export class TablePresenter {
  /**
   * A row of the listing: never the code of the `methods`. No one edits a
   * script from a grid; whoever edits loads `GET /tables/:slug`.
   */
  static listItem(table: TableRecord): TableRecord {
    return { ...table, methods: Table.blankMethods(table.methods) }
  }

  /**
   * The detail. Whoever may update the table gets it whole (the field screen
   * sends `methods` back on the `PUT`); the rest gets the code blank, and the
   * visitor without a session gets the owner without the e-mail.
   */
  static show(
    table: TableRecord,
    reader: { readonly canManage: boolean; readonly anonymous: boolean },
  ): TableShowView {
    if (reader.canManage) return table

    let owner: TableOwnerView = table.owner
    if (reader.anonymous && table.owner) {
      const { email: _email, ...ownerRef } = table.owner
      owner = ownerRef
    }

    return { ...TablePresenter.listItem(table), owner }
  }
}
