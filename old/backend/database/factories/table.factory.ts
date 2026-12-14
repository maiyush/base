import crypto from 'node:crypto'

import { TABLE_STYLE, TABLE_TYPE } from '@lowcodejs/shared'
import type { Table } from '@lowcodejs/shared'

import { UserFactory } from './user.factory'

/** Table records for the specs. */
export class TableFactory {
  /**
   * A complete `Table` (LIST, no fields, owned by `makeUser`) with whatever the
   * case overrides. Replaces the specs' `{ ... } as Table`.
   */
  static readonly makeTable = (overrides: Partial<Table> = {}): Table => {
    return {
      _id: crypto.randomUUID(),
      _schema: {},
      name: 'Tabela',
      description: null,
      logo: null,
      slug: 'tabela',
      fields: [],
      type: TABLE_TYPE.TABLE,
      style: TABLE_STYLE.LIST,
      owner: UserFactory.makeUser(),
      permissions: null,
      members: [],
      fieldOrderList: [],
      fieldOrderForm: [],
      fieldOrderFilter: [],
      fieldOrderDetail: [],
      methods: {
        onLoad: { code: null },
        beforeSave: { code: null },
        afterSave: { code: null },
      },
      groups: [],
      order: null,
      layoutFields: {
        title: null,
        description: null,
        cover: null,
        category: null,
        startDate: null,
        endDate: null,
        color: null,
        participants: null,
        reminder: null,
      },
      googleDriveFields: {
        name: null,
        mimeType: null,
        owner: null,
        modifiedTime: null,
        link: null,
        thumbnail: null,
      },
      rowSlugFieldId: null,
      createdAt: new Date(),
      updatedAt: null,
      trashedAt: null,
      trashed: false,
      ...overrides,
    }
  }
}
