import { fromAny } from '@total-typescript/shoehorn'

import type {
  AdministratorMenuShowResponse,
  AdministratorUserGroupShowResponse,
  AdministratorUserShowResponse,
  AdministratorWorkspaceMemberShowResponse,
  DocumentResponse,
  WorkspaceFieldShowResponse,
  WorkspaceFileShowResponse,
  WorkspaceRowFieldValueResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableGroupResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import {
  FIELD_TYPE,
  MENU_ITEM_TYPE,
  TABLE_STYLE,
  TABLE_TYPE,
  USER_STATUS,
} from './entity'

/**
 * Typed entity factories, for tests only.
 *
 * Each one returns the **whole** entity, with neutral defaults, and the test
 * overrides only what the case reads. It was the `{ ... } as unknown as Field` in each
 * file: the assertion silenced the compiler, and a new required field in the type
 * slipped through the doubles unseen. Here it breaks compilation once,
 * in this file.
 */

const BASE: DocumentResponse = {
  _id: 'id',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: null,
  trashedAt: null,
  trashed: false,
}

export function makeGroup(
  overrides: Partial<AdministratorUserGroupShowResponse> = {},
): AdministratorUserGroupShowResponse {
  return {
    ...BASE,
    name: 'Grupo',
    slug: 'grupo',
    description: null,
    permissions: [],
    encompasses: [],
    ...overrides,
  }
}

export function makeUser(
  overrides: Partial<AdministratorUserShowResponse> = {},
): AdministratorUserShowResponse {
  return {
    ...BASE,
    name: 'Usuario',
    email: 'usuario@exemplo.com',
    status: USER_STATUS.ACTIVE,
    group: makeGroup(),
    groups: [],
    notificationsEnabled: false,
    ...overrides,
  }
}

export function makeStorage(
  overrides: Partial<WorkspaceFileShowResponse> = {},
): WorkspaceFileShowResponse {
  return {
    ...BASE,
    url: 'https://bucket.example/arquivo',
    filename: 'arquivo',
    mimetype: 'application/octet-stream',
    size: 0,
    originalName: 'arquivo',
    ...overrides,
  }
}

export function makeField(
  overrides: Partial<WorkspaceFieldShowResponse> = {},
): WorkspaceFieldShowResponse {
  return {
    ...BASE,
    name: 'Campo',
    slug: 'campo',
    type: FIELD_TYPE.TEXT_SHORT,
    required: false,
    multiple: false,
    format: null,
    showInFilter: false,
    widthInForm: null,
    widthInList: null,
    widthInDetail: null,
    defaultValue: null,
    relationship: null,
    dropdown: [],
    category: [],
    group: null,
    ...overrides,
  }
}

export function makeGroupConfiguration(
  overrides: Partial<WorkspaceTableGroupResponse> = {},
): WorkspaceTableGroupResponse {
  return {
    slug: 'grupo',
    name: 'Grupo',
    fields: [],
    _schema: {},
    ...overrides,
  }
}

export function makeTable(
  overrides: Partial<WorkspaceTableShowResponse> = {},
): WorkspaceTableShowResponse {
  return {
    ...BASE,
    _schema: {},
    name: 'Tabela',
    description: null,
    logo: null,
    slug: 'tabela',
    fields: [],
    type: TABLE_TYPE.TABLE,
    style: TABLE_STYLE.LIST,
    owner: makeUser(),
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
    ...overrides,
  }
}

export function makeMenu(
  overrides: Partial<AdministratorMenuShowResponse> = {},
): AdministratorMenuShowResponse {
  return {
    ...BASE,
    name: 'Menu',
    slug: 'menu',
    type: MENU_ITEM_TYPE.SEPARATOR,
    table: null,
    parent: null,
    url: null,
    html: null,
    icon: null,
    owner: null,
    order: 0,
    isInitial: false,
    extension: null,
    ...overrides,
  }
}

export function makeWorkspaceMember(
  overrides: Partial<AdministratorWorkspaceMemberShowResponse> = {},
): AdministratorWorkspaceMemberShowResponse {
  return {
    ...BASE,
    workspace: 'workspace',
    user: makeUser(),
    groups: [],
    invitedBy: null,
    ...overrides,
  }
}

/** A row with the natives filled in; `values` are the dynamic fields. */
export function makeRow(
  values: Record<string, WorkspaceRowFieldValueResponse> = {},
): WorkspaceRowShowResponse {
  return {
    _id: 'row',
    creator: makeUser(),
    createdAt: BASE.createdAt,
    updatedAt: null,
    trashedAt: null,
    ...values,
  }
}

/**
 * The row as the API delivers it: the body goes through `JSON.parse` (`request()` in
 * `integrations/tanstack-query/http.ts`) and arrives unvalidated. It is the path of
 * out-of-contract data (deleted creator, crooked list item) the row readers
 * must withstand, and which `makeRow` cannot build because it is typed.
 */
export function rowFromApiJson(
  body: Record<string, unknown>,
): WorkspaceRowShowResponse {
  return fromAny<WorkspaceRowShowResponse, unknown>(
    JSON.parse(JSON.stringify(body)),
  )
}
