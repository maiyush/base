import { existsSync, readFileSync } from 'node:fs'

import { request } from '@playwright/test'
import type { APIRequestContext, APIResponse } from '@playwright/test'

import { ACTORS, statePath } from './actors'
import type { ActorKey } from './actors'
import { API_URL, APP_URL, uniq } from './env'
import { typed } from './narrow'

/**
 * The e2e HTTP client (docs/USER-FLOWS.md 0.8). Every domain route carries
 * `X-Workspace: <slug>`; the slug is the one from the actor's `activeWorkspaceSlug` cookie.
 * The run's seed is `./seed`.
 */
export { API_URL, APP_URL }

export function workspaceFromState(path: string): string {
  const state = typed<{ cookies: Array<{ name: string; value: string }> }>(
    JSON.parse(readFileSync(path, 'utf8')),
  )
  const slug = state.cookies.find(
    (c) => c.name === 'activeWorkspaceSlug',
  )?.value
  if (!slug) throw new Error(`storageState ${path} sem activeWorkspaceSlug`)
  return decodeURIComponent(slug)
}

export async function apiAs(
  path: string,
  workspace?: string,
): Promise<APIRequestContext> {
  return request.newContext({
    baseURL: API_URL,
    storageState: path,
    extraHTTPHeaders: {
      Origin: APP_URL,
      ...(workspace && { 'X-Workspace': workspace }),
    },
  })
}

/** Actor context (auth.setup storageState) in its cookie workspace (or `ws`). */
export async function apiAsActor(
  key: ActorKey,
  ws?: string,
): Promise<APIRequestContext> {
  return apiAs(statePath(key), ws ?? workspaceFromState(statePath(key)))
}

/** Fails loudly: a broken seed must not turn into an "empty screen" in the test. */
export async function ok<T>(res: APIResponse): Promise<T> {
  if (!res.ok())
    throw new Error(`${res.url()} -> ${res.status()} ${await res.text()}`)
  const text = await res.text()
  if (!text) return typed<T>(undefined)
  return typed<T>(JSON.parse(text))
}

/**
 * Status and `code` of the error envelope in a single read, for a single comparison
 * (`toEqual({ status: 403, code: '...' })`) instead of "if it came 403, check the
 * code". A non-JSON body comes out without `code`, and the comparison points at the status.
 */
export async function statusAndCode(res: {
  status: () => number
  text: () => Promise<string>
}): Promise<{ status: number; code: string | undefined }> {
  const text = await res.text()
  let code: string | undefined
  try {
    code = typed<{ code?: string }>(JSON.parse(text)).code
  } catch {
    code = undefined
  }
  return { status: res.status(), code }
}

/** Sign-in through the API, new context with the given `X-Workspace` (no state file). */
export async function signIn(
  email: string,
  password: string,
  ws?: string,
): Promise<APIRequestContext> {
  const ctx = await request.newContext({
    baseURL: API_URL,
    extraHTTPHeaders: { Origin: APP_URL, ...(ws && { 'X-Workspace': ws }) },
  })
  await ok(
    await ctx.post('/authentication/sign-in', { data: { email, password } }),
  )
  return ctx
}

// ------------------------------------------------------------------ domain types

export type FieldDoc = {
  _id: string
  slug: string
  name: string
  type: string
  multiple?: boolean
  native?: boolean
  format?: string | null
  trashed?: boolean
  dropdown?: Array<{ id: string; label: string }>
  category?: Array<{ id: string; label: string; children?: Array<unknown> }>
  relationship?: { table?: { slug: string }; relationshipId?: string } | null
  group?: { slug: string } | null
  locked?: boolean
  widthInList?: number
  widthInForm?: number
}
type Method = { code: string | null } | null
export type TableDoc = {
  _id: string
  slug: string
  name: string
  style: string
  fields: Array<FieldDoc>
  permissions: Record<string, { kind: string; group?: unknown }>
  description?: string | null
  logo?: unknown
  fieldOrderList?: Array<unknown>
  fieldOrderForm?: Array<unknown>
  fieldOrderFilter?: Array<unknown>
  fieldOrderDetail?: Array<unknown>
  methods?: { beforeSave?: Method; afterSave?: Method; onLoad?: Method }
  order?: { field?: unknown; direction?: string | null } | null
  layoutFields?: unknown
  rowSlugFieldId?: unknown
  members?: Array<{ user: unknown; profile: string }>
  groups?: Array<{ slug: string; fields: Array<{ _id: string; slug: string }> }>
}

export const TABLE_ACTIONS = [
  'VIEW_TABLE',
  'UPDATE_TABLE',
  'CREATE_FIELD',
  'UPDATE_FIELD',
  'REMOVE_FIELD',
  'VIEW_FIELD',
  'CREATE_ROW',
  'UPDATE_ROW',
  'REMOVE_ROW',
  'VIEW_ROW',
  'EXPORT_ROW_CSV',
  'IMPORT_ROW_CSV',
] as const

export type Binding = {
  kind: 'NOBODY' | 'PUBLIC' | 'GROUP'
  group: string | null
}
export type Preset = 'PRIVATE' | 'RESTRICTED' | 'OPEN' | 'PUBLIC' | 'SURVEY'

/** Mirror of `applyCollaborationPreset` (frontend/src/lib/table-permission-presets.ts). */
export function presetPermissions(
  preset: Preset,
  registered: string,
): Record<string, Binding> {
  const p: Record<string, Binding> = {}
  for (const a of TABLE_ACTIONS) p[a] = { kind: 'NOBODY', group: null }
  const g = (): Binding => ({ kind: 'GROUP', group: registered })
  const pub = (): Binding => ({ kind: 'PUBLIC', group: null })
  if (preset === 'RESTRICTED') {
    p.VIEW_TABLE = g()
    p.VIEW_ROW = g()
    p.EXPORT_ROW_CSV = g()
  }
  if (preset === 'OPEN') {
    p.VIEW_TABLE = g()
    p.VIEW_ROW = g()
    p.CREATE_ROW = g()
    p.EXPORT_ROW_CSV = g()
    p.IMPORT_ROW_CSV = g()
  }
  if (preset === 'PUBLIC') {
    p.VIEW_TABLE = pub()
    p.VIEW_ROW = pub()
    p.CREATE_ROW = g()
    p.EXPORT_ROW_CSV = pub()
    p.IMPORT_ROW_CSV = g()
  }
  if (preset === 'SURVEY') {
    p.CREATE_ROW = pub()
    p.IMPORT_ROW_CSV = pub()
  }
  return p
}

export const idOf = (v: unknown): string | null => {
  if (v && typeof v === 'object') {
    if ('_id' in v && typeof v._id === 'string') return v._id
    return null
  }
  if (typeof v === 'string') return v
  return null
}

export async function getTable(
  api: APIRequestContext,
  slug: string,
): Promise<TableDoc> {
  return ok<TableDoc>(await api.get(`/tables/${slug}`))
}

/** `PUT /tables/{slug}` reads and resends the whole document, applying `patch`. */
export async function putTable(
  api: APIRequestContext,
  slug: string,
  patch: Record<string, unknown>,
): Promise<TableDoc> {
  const t = await getTable(api, slug)
  const body = {
    name: t.name,
    description: t.description ?? null,
    logo: idOf(t.logo),
    style: t.style,
    fieldOrderList: (t.fieldOrderList ?? []).map(idOf),
    fieldOrderForm: (t.fieldOrderForm ?? []).map(idOf),
    fieldOrderFilter: (t.fieldOrderFilter ?? []).map(idOf),
    fieldOrderDetail: (t.fieldOrderDetail ?? []).map(idOf),
    methods: {
      beforeSave: { code: t.methods?.beforeSave?.code || null },
      afterSave: { code: t.methods?.afterSave?.code || null },
      onLoad: { code: t.methods?.onLoad?.code || null },
    },
    order:
      (t.order?.field && {
        field: idOf(t.order.field),
        direction: t.order.direction,
      }) ||
      null,
    layoutFields: t.layoutFields ?? undefined,
    rowSlugFieldId: idOf(t.rowSlugFieldId),
    permissions: t.permissions,
    members: (t.members ?? []).map((m) => ({
      user: idOf(m.user),
      profile: m.profile,
    })),
    ...patch,
  }
  return ok<TableDoc>(await api.put(`/tables/${slug}`, { data: body }))
}

export async function createTable(
  api: APIRequestContext,
  name: string,
  style = 'LIST',
): Promise<TableDoc> {
  return ok<TableDoc>(await api.post('/tables', { data: { name, style } }))
}

export async function createField(
  api: APIRequestContext,
  table: string,
  field: Record<string, unknown>,
): Promise<FieldDoc> {
  return ok<FieldDoc>(
    await api.post(`/tables/${table}/fields`, { data: field }),
  )
}

export async function createGroupField(
  api: APIRequestContext,
  table: string,
  group: string,
  field: Record<string, unknown>,
): Promise<FieldDoc> {
  return ok<FieldDoc>(
    await api.post(`/tables/${table}/groups/${group}/fields`, { data: field }),
  )
}

export async function createRow(
  api: APIRequestContext,
  table: string,
  data: Record<string, unknown>,
): Promise<{ _id: string }> {
  return ok<{ _id: string }>(await api.post(`/tables/${table}/rows`, { data }))
}

type RowList = {
  data: Array<Record<string, unknown> & { _id: string }>
  meta: { total: number }
}

export async function listRows(
  api: APIRequestContext,
  table: string,
  params: Record<string, string | number> = {},
): Promise<RowList> {
  return ok<RowList>(
    await api.get(`/tables/${table}/rows/paginated`, {
      params: { page: 1, perPage: 100, ...params },
    }),
  )
}

/** Full multipart upload (`POST /files` -> PUT of the parts -> complete). Returns the `_id`. */
export async function uploadFile(
  api: APIRequestContext,
  file: { name: string; mimeType: string; buffer: Buffer },
): Promise<string> {
  const init = await ok<{
    file: { _id: string }
    partSize: number
    parts: Array<{
      partNumber: number
      url: string
      headers: Record<string, string>
    }>
  }>(
    await api.post('/files', {
      data: {
        fileName: file.name,
        mimeType: file.mimeType,
        size: file.buffer.length,
      },
    }),
  )
  const anon = await request.newContext({
    extraHTTPHeaders: { Origin: APP_URL },
  })
  const parts: Array<{ partNumber: number; eTag: string }> = []
  for (const p of init.parts) {
    const chunk = file.buffer.subarray(
      (p.partNumber - 1) * init.partSize,
      p.partNumber * init.partSize,
    )
    let url
    if (p.url.startsWith('http')) url = p.url
    else url = `${API_URL}${p.url}`
    const put = await ok<{ eTag: string }>(
      await anon.put(url, {
        data: chunk,
        // What the URL signed (the type, on S3) is sent back unchanged.
        headers: p.headers,
      }),
    )
    parts.push({ partNumber: p.partNumber, eTag: put.eTag })
  }
  await anon.dispose()
  await ok(
    await api.post(`/files/${init.file._id}/complete`, { data: { parts } }),
  )
  return init.file._id
}

/** Valid 1x1 PNG (~70 bytes), for covers and logos. */
export const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

// ------------------------------------------------------------------ seed (section 1)

export type Seed = {
  WS_A: string
  WS_A_ID: string
  WS_B: string
  WS_B_ID: string
  groups: {
    MASTER: string
    ADMINISTRATOR: string
    MANAGER: string
    REGISTERED: string
    CUSTOM: string
  }
  users: Record<ActorKey, string>
  tables: Record<string, { _id: string; slug: string; rows: Array<string> }>
}

/** Written by `./seed-fixtures` (project actors). */
export const SEED_FILE = 'e2e/results/seed.json'

let cachedSeed: Seed | null = null
/** What the seed created (ids, slugs). Read by the specs. */
export function seed(): Seed {
  if (!cachedSeed) {
    if (!existsSync(SEED_FILE))
      throw new Error(
        'e2e/results/seed.json ausente: rode o projeto actors (auth.setup.ts)',
      )
    cachedSeed = typed<Seed>(JSON.parse(readFileSync(SEED_FILE, 'utf8')))
  }
  return cachedSeed
}

/** The seed just written by `./seed-fixtures`, so `seed()` does not reread it. */
export function rememberSeed(s: Seed): void {
  cachedSeed = s
}

/** Resets 5 active records in `e2e-lixeira` (before a destructive flow). */
export async function resetTrashTable(
  api: APIRequestContext,
): Promise<Array<string>> {
  const rows = await listRows(api, 'e2e-lixeira')
  const ids = rows.data.map((r) => r._id)
  while (ids.length < 5)
    ids.push(
      (await createRow(api, 'e2e-lixeira', { titulo: `Descartavel ${uniq()}` }))
        ._id,
    )
  return ids
}

export { ACTORS }

export async function master(): Promise<APIRequestContext> {
  return apiAsActor('master')
}
