import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

import type { APIRequestContext } from '@playwright/test'

import { actor } from './actors'
import type { ActorKey } from './actors'
import {
  PNG_1PX,
  SEED_FILE,
  createField,
  createGroupField,
  createRow,
  createTable,
  getTable,
  listRows,
  ok,
  presetPermissions,
  putTable,
  rememberSeed,
  seed,
  signIn,
  uploadFile,
} from './api'
import type { FieldDoc, Preset, Seed, TableDoc } from './api'
import {
  MASTER_EMAIL,
  MASTER_PASSWORD,
  WS_B,
  resetRateLimit,
  uniq,
} from './env'
import { defined, typed } from './narrow'

/**
 * The seeding of the e2e run (docs/USER-FLOWS.md section 1): the actors, the two
 * workspaces and the fixture tables, written to `SEED_FILE`; the specs read it
 * through `seed()` in `./api`.
 */

/** The tables seeded in a previous run, so the actors seed does not delete them. */
function previousTables(): Seed['tables'] {
  if (!existsSync(SEED_FILE)) return {}
  return typed<Seed>(JSON.parse(readFileSync(SEED_FILE, 'utf8'))).tables ?? {}
}

type SystemGroup = { _id: string; slug: string; name: string }

async function systemGroups(
  api: APIRequestContext,
): Promise<Record<string, string>> {
  const list = await ok<Array<SystemGroup> | { data: Array<SystemGroup> }>(
    await api.get('/user-group'),
  )
  let arr
  if (Array.isArray(list)) arr = list
  else arr = list.data
  return Object.fromEntries(arr.map((g) => [g.slug, g._id]))
}

async function findUser(
  api: APIRequestContext,
  email: string,
): Promise<string | null> {
  const res = await api.get('/users/paginated', {
    params: { page: 1, perPage: 50, search: email },
  })
  if (!res.ok()) return null
  const body = typed<{ data: Array<{ _id: string; email: string }> }>(
    await res.json(),
  )
  return body.data.find((u) => u.email === email)?._id ?? null
}

async function ensureUser(
  api: APIRequestContext,
  key: ActorKey,
  group: string,
): Promise<string> {
  const a = actor(key)
  const found = await findUser(api, a.email)
  if (found) return found
  const res = await api.post('/users', {
    data: { name: a.name, email: a.email, password: a.password, group },
  })
  if (res.status() === 409) {
    const again = await findUser(api, a.email)
    if (again) return again
  }
  return (await ok<{ _id: string }>(res))._id
}

/**
 * Creates (idempotent) actors, custom group, second workspace and members (1.1, 1.2).
 * Writes `e2e/results/seed.json`. Needs the MASTER from SETUP-02.
 */
export async function seedActors(): Promise<Seed> {
  resetRateLimit()
  mkdirSync('e2e/results', { recursive: true })
  const bare = await signIn(MASTER_EMAIL, MASTER_PASSWORD)
  const wsList = await ok<{
    data: Array<{ _id: string; slug: string; isDefault: boolean }>
  }>(await bare.get('/workspaces'))
  const wsA = wsList.data.find((w) => w.isDefault) ?? wsList.data[0]
  if (!wsA)
    throw new Error('nenhum ambiente: o SETUP-03 nao criou o ambiente padrao')
  let wsB = wsList.data.find((w) => w.slug === WS_B)
  if (!wsB)
    wsB = await ok(
      await bare.post('/workspaces', {
        data: { name: 'E2E Outro', slug: WS_B },
      }),
    )
  await bare.dispose()

  const A = await signIn(MASTER_EMAIL, MASTER_PASSWORD, wsA.slug)
  const B = await signIn(MASTER_EMAIL, MASTER_PASSWORD, defined(wsB).slug)
  const gA = await systemGroups(A)
  const gB = await systemGroups(B)

  // Custom group (1.1): MANAGE_MENU, USE_CLONE_TABLE, CREATE_TABLE. A system group cannot
  // be included (403 SYSTEM_GROUP_PROTECTED): the `custom` actor gets REGISTERED + this group
  // through the workspace membership.
  let custom = Object.entries(gA).find(([slug]) =>
    /operadores/i.test(slug),
  )?.[1]
  if (!custom) {
    const perms = await ok<Array<{ _id: string; slug: string }>>(
      await A.get('/permissions'),
    )
    const P = Object.fromEntries(perms.map((p) => [p.slug, p._id]))
    const created = await ok<{ _id: string }>(
      await A.post('/user-group', {
        data: {
          name: 'E2E Operadores',
          description: 'Grupo custom da suite E2E',
          permissions: ['MANAGE_MENU', 'USE_CLONE_TABLE', 'CREATE_TABLE']
            .map((s) => P[s])
            .filter(Boolean),
        },
      }),
    )
    custom = created._id
  }

  const users: Partial<Record<ActorKey, string>> = {}
  const me = await ok<{ _id: string }>(await A.get('/profile'))
  users.master = me._id
  const byKey: Array<[ActorKey, string]> = [
    ['admin', defined(gA.ADMINISTRATOR)],
    ['manager', defined(gA.MANAGER)],
    ['registered', defined(gA.REGISTERED)],
    ['custom', defined(gA.REGISTERED)],
    ['t-owner', defined(gA.REGISTERED)],
    ['t-admin', defined(gA.REGISTERED)],
    ['t-editor', defined(gA.REGISTERED)],
    ['t-contrib', defined(gA.REGISTERED)],
    ['t-viewer', defined(gA.REGISTERED)],
  ]
  for (const [key, group] of byKey) users[key] = await ensureUser(A, key, group)
  users.outsider = await ensureUser(B, 'outsider', defined(gB.REGISTERED))
  await ok(
    await A.put(`/workspaces/${wsA._id}/members/${users.custom}`, {
      data: { groups: [gA.REGISTERED, custom] },
    }),
  )

  const out: Seed = {
    WS_A: wsA.slug,
    WS_A_ID: wsA._id,
    WS_B: defined(wsB).slug,
    WS_B_ID: defined(wsB)._id,
    groups: {
      MASTER: defined(gA.MASTER),
      ADMINISTRATOR: defined(gA.ADMINISTRATOR),
      MANAGER: defined(gA.MANAGER),
      REGISTERED: defined(gA.REGISTERED),
      CUSTOM: custom,
    },
    users: {
      master: defined(users.master),
      admin: defined(users.admin),
      manager: defined(users.manager),
      registered: defined(users.registered),
      custom: defined(users.custom),
      't-owner': defined(users['t-owner']),
      't-admin': defined(users['t-admin']),
      't-editor': defined(users['t-editor']),
      't-contrib': defined(users['t-contrib']),
      't-viewer': defined(users['t-viewer']),
      outsider: defined(users.outsider),
    },
    tables: previousTables(),
  }
  writeFileSync(SEED_FILE, JSON.stringify(out, null, 2))
  rememberSeed(out)
  await A.dispose()
  await B.dispose()
  return out
}

// ------------------------------------------------------------------ fixture tables (1.3)

const PUB3 = {
  list: { kind: 'PUBLIC', group: null },
  form: { kind: 'PUBLIC', group: null },
  detail: { kind: 'PUBLIC', group: null },
}

async function tableExists(
  api: APIRequestContext,
  slug: string,
): Promise<boolean> {
  return (await api.get(`/tables/${slug}`)).status() === 200
}

async function enableTool(
  api: APIRequestContext,
  extensionId: string,
): Promise<void> {
  const ext = await ok<
    Array<{ _id: string; extensionId: string; type: string; enabled: boolean }>
  >(await api.get('/extensions'))
  const e = ext.find((x) => x.extensionId === extensionId)
  if (e && !e.enabled)
    await ok(
      await api.patch(`/extensions/${e._id}/toggle`, {
        data: { enabled: true },
      }),
    )
}

/** Copies the `template` as a new table named `name` (`/tools/clone-table`). */
export async function cloneTable(
  api: APIRequestContext,
  template: string,
  name: string,
): Promise<TableDoc> {
  const r = await ok<{ tableId: string; slug: string }>(
    await api.post('/tools/clone-table', {
      data: { baseTableId: template, name },
    }),
  )
  return getTable(api, r.slug)
}

const addDays = (d: number, h = 9): string => {
  const x = new Date()
  x.setHours(h, 0, 0, 0)
  x.setDate(x.getDate() + d)
  return x.toISOString()
}

/** Sample value for a field, by type (used in the cloned templates). */
function sampleValue(
  f: FieldDoc,
  i: number,
  ctx: { users: Array<string>; files: Array<string> },
): unknown {
  switch (f.type) {
    case 'TEXT_SHORT': {
      if (f.format === 'INTEGER') return String((i * 17) % 100)
      if (f.format === 'DECIMAL') return String(((i * 17) % 100) + 0.5)
      // ALPHA_NUMERIC is `^[a-zA-Z0-9]+$` (no spaces): the seeded value complies.
      const base = f.name.normalize('NFD').replace(/[^a-zA-Z0-9]/g, '')
      if (f.format === 'ALPHA_NUMERIC') return `${base}${i + 1}`
      return `${f.name} ${i + 1}`
    }
    case 'TEXT_LONG':
      return `Descricao ${i + 1} de ${f.name}`
    case 'DROPDOWN': {
      const opt = f.dropdown?.[i % (f.dropdown.length || 1)]
      if (opt) return [opt.id]
      return undefined
    }
    case 'DATE': {
      // End/finish/due date falls 3 days after the start one.
      const isEnd =
        f.slug.includes('fim') ||
        f.slug.includes('termino') ||
        f.slug.includes('vencimento')
      return addDays(i, 9 + 3 * Number(isEnd))
    }
    case 'USER':
      if (!ctx.users.length) return undefined
      return [ctx.users[i % ctx.users.length]]
    case 'CATEGORY': {
      const c = f.category?.[i % (f.category.length || 1)]
      if (c) return [c.id]
      return undefined
    }
    case 'FILE':
      if (!ctx.files.length) return undefined
      return [ctx.files[i % ctx.files.length]]
    default:
      return undefined
  }
}

async function fillRows(
  api: APIRequestContext,
  table: TableDoc,
  n: number,
  ctx: { users: Array<string>; files: Array<string> },
  over: (i: number) => Record<string, unknown> = () => ({}),
): Promise<Array<string>> {
  const ids: Array<string> = []
  const fields = table.fields.filter((f) => !f.native && !f.trashed && !f.group)
  for (let i = 0; i < n; i++) {
    const data: Record<string, unknown> = {}
    for (const f of fields) {
      const v = sampleValue(f, i, ctx)
      if (v !== undefined) data[f.slug] = v
    }
    ids.push((await createRow(api, table.slug, { ...data, ...over(i) }))._id)
  }
  return ids
}

/**
 * Creates the section 1.3 tables in the default workspace (idempotent by slug) and the records.
 * Style tables with field requirements (kanban, gantt, forum, calendar, card,
 * mosaic, document) are born from the template (`/tools/clone-table`), as the user would do.
 */
export async function seedFixtures(): Promise<Seed> {
  const s = seed()
  const A = await signIn(MASTER_EMAIL, MASTER_PASSWORD, s.WS_A)
  const B = await signIn(MASTER_EMAIL, MASTER_PASSWORD, s.WS_B)
  const REG = s.groups.REGISTERED
  const people = [s.users.master, s.users.registered, s.users['t-editor']]
  const png = await uploadFile(A, {
    name: 'capa.png',
    mimeType: 'image/png',
    buffer: PNG_1PX,
  })
  const ctx = { users: people, files: [png] }
  await enableTool(A, 'clone-table')

  const put = async (
    slug: string,
    preset: Preset,
    extra: Record<string, unknown> = {},
  ): Promise<void> => {
    await putTable(A, slug, {
      permissions: presetPermissions(preset, REG),
      ...extra,
    })
  }
  // Every new table is born with a required `nome`: fills it with the record main text.
  const rowA = async (
    slug: string,
    data: Record<string, unknown>,
  ): Promise<{ _id: string }> => {
    const main = Object.values(data).find((v) => typeof v === 'string')
    return createRow(A, slug, { nome: main ?? `Registro ${uniq()}`, ...data })
  }
  const remember = (
    key: string,
    t: { _id: string; slug: string },
    rows: Array<string>,
  ): void => {
    s.tables[key] = { _id: t._id, slug: t.slug, rows }
    writeFileSync(SEED_FILE, JSON.stringify(s, null, 2))
  }
  const slugify = (n: string): string =>
    n
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
  /**
   * Ensures the table and the fields (resumable: creates only what is missing; every new table is born
   * with the `nome` field). Returns the document if the table has no records, otherwise `null`.
   */
  const plain = async (
    slug: string,
    name: string,
    fields: Array<Record<string, unknown>>,
    style = 'LIST',
  ): Promise<TableDoc | null> => {
    if (!(await tableExists(A, slug))) {
      const created = await createTable(A, name, style)
      if (created.slug !== slug)
        throw new Error(`slug ${created.slug} != ${slug}`)
    }
    let doc = await getTable(A, slug)
    for (const f of fields) {
      if (doc.fields.some((x) => x.slug === slugify(String(f.name)))) continue
      await createField(A, slug, { permissions: PUB3, ...f })
    }
    doc = await getTable(A, slug)
    if ((await listRows(A, slug)).meta.total === 0) return doc
    return null
  }

  // e2e-alvo
  let t = await plain('e2e-alvo', 'E2E Alvo', [
    { name: 'Nome', type: 'TEXT_SHORT' },
    { name: 'Codigo', type: 'TEXT_SHORT' },
  ])
  if (t) {
    await put('e2e-alvo', 'RESTRICTED')
    const rows: Array<string> = []
    for (let i = 1; i <= 5; i++)
      rows.push(
        (await rowA('e2e-alvo', { nome: `Alvo ${i}`, codigo: `A-${i}` }))._id,
      )
    remember('e2e-alvo', t, rows)
  }
  const alvo = await getTable(A, 'e2e-alvo')
  const targetName = defined(alvo.fields.find((f) => f.slug === 'nome'))

  // e2e-todos-campos
  t = await plain('e2e-todos-campos', 'E2E Todos Campos', [
    {
      name: 'Texto',
      type: 'TEXT_SHORT',
      format: 'ALPHA_NUMERIC',
      required: true,
    },
    { name: 'Inteiro', type: 'TEXT_SHORT', format: 'INTEGER' },
    { name: 'Email', type: 'TEXT_SHORT', format: 'EMAIL' },
    { name: 'Cpf', type: 'TEXT_SHORT', format: 'CPF' },
    { name: 'Longo', type: 'TEXT_LONG', format: 'PLAIN_TEXT' },
    { name: 'Rico', type: 'TEXT_LONG', format: 'RICH_TEXT' },
    // `status` collides with the native STATUS field (409): the script slug becomes `situacao`.
    {
      name: 'Situação',
      type: 'DROPDOWN',
      dropdown: [
        { id: 'aberto', label: 'Aberto' },
        { id: 'fechado', label: 'Fechado' },
        { id: 'pendente', label: 'Pendente' },
      ],
    },
    {
      name: 'Tags',
      type: 'DROPDOWN',
      multiple: true,
      dropdown: [
        { id: 'urgente', label: 'Urgente' },
        { id: 'interno', label: 'Interno' },
        { id: 'cliente', label: 'Cliente' },
      ],
    },
    { name: 'Data', type: 'DATE', format: 'dd/MM/yyyy' },
    { name: 'Arquivo', type: 'FILE' },
    { name: 'Anexos', type: 'FILE', multiple: true },
    {
      // N:1: the 30 records point to 5 targets. A non-multiple mirror is 1:1 on both databases (FE-016).
      name: 'Alvo',
      type: 'RELATIONSHIP',
      relationship: {
        table: { _id: alvo._id, slug: alvo.slug },
        field: { _id: targetName._id, slug: 'nome' },
        order: 'asc',
        mirror: { multiple: true, visible: false },
      },
    },
    {
      name: 'Categoria',
      type: 'CATEGORY',
      category: [
        {
          id: 'produto',
          label: 'Produto',
          children: [
            { id: 'software', label: 'Software', children: [] },
            { id: 'hardware', label: 'Hardware', children: [] },
          ],
        },
        {
          id: 'servico',
          label: 'Serviço',
          children: [{ id: 'suporte', label: 'Suporte', children: [] }],
        },
      ],
    },
    { name: 'Curtir', type: 'REACTION' },
    { name: 'Nota', type: 'EVALUATION' },
    { name: 'Responsavel', type: 'USER' },
    { name: 'Grupos', type: 'USER_GROUP' },
    {
      name: 'Aviso',
      type: 'HTML_CONTENT',
      htmlContent: '<p>Aviso da tabela E2E</p>',
    },
    { name: 'Itens', type: 'FIELD_GROUP', multiple: true },
  ])
  if (t) {
    const itens = await ok<{ fields?: Array<FieldDoc> } | Array<FieldDoc>>(
      await A.get('/tables/e2e-todos-campos/groups/itens/fields'),
    ).catch(() => [])
    let itemFields: Array<FieldDoc>
    if (Array.isArray(itens)) itemFields = itens
    else itemFields = itens.fields ?? []
    const have = itemFields.map((f) => f.slug)
    if (!have.includes('descricao'))
      await createGroupField(A, 'e2e-todos-campos', 'itens', {
        name: 'Descricao',
        type: 'TEXT_SHORT',
        permissions: PUB3,
      })
    if (!have.includes('quantidade'))
      await createGroupField(A, 'e2e-todos-campos', 'itens', {
        name: 'Quantidade',
        type: 'TEXT_SHORT',
        format: 'INTEGER',
        permissions: PUB3,
      })
    await put('e2e-todos-campos', 'RESTRICTED')
    const status = ['aberto', 'fechado', 'pendente']
    const rows: Array<string> = []
    for (let i = 1; i <= 30; i++) {
      rows.push(
        (
          await rowA('e2e-todos-campos', {
            texto: `Registro${String(i).padStart(2, '0')}`,
            inteiro: String(i * 3),
            email: `registro${i}@e2e.local`,
            cpf: '123.456.789-09',
            longo: `Texto longo do registro ${i}`,
            rico: `Conteudo **rico** ${i}`,
            situacao: [status[i % 3]],
            tags: [['interno', 'cliente'], ['urgente']][i % 2],
            data: addDays(i - 15, 12),
            alvo: [defined(s.tables['e2e-alvo']).rows[i % 5]],
            categoria: [['suporte', 'software'][i % 2]],
            responsavel: [people[i % people.length]],
            grupos: [REG],
            ...(i <= 3 && { arquivo: [png] }),
            itens: [{ descricao: `Item ${i}`, quantidade: String(i) }],
          })
        )._id,
      )
    }
    remember('e2e-todos-campos', t, rows)
  }

  // e2e-membros (Private + roles)
  t = await plain('e2e-membros', 'E2E Membros', [
    { name: 'Titulo', type: 'TEXT_SHORT' },
  ])
  if (t) {
    // t-owner is the actual owner (`owner`): OWNER in the membership of whoever is not the owner becomes ADMIN on the
    // backend, and the "owner" actor was testing the administrator role.
    await put('e2e-membros', 'PRIVATE', {
      owner: s.users['t-owner'],
      members: [
        { user: s.users['t-owner'], profile: 'OWNER' },
        { user: s.users['t-admin'], profile: 'ADMIN' },
        { user: s.users['t-editor'], profile: 'EDITOR' },
        { user: s.users['t-contrib'], profile: 'CONTRIBUTOR' },
        { user: s.users['t-viewer'], profile: 'VIEWER' },
      ],
    })
    const rows: Array<string> = []
    for (let i = 1; i <= 3; i++)
      rows.push((await rowA('e2e-membros', { titulo: `Membro ${i}` }))._id)
    remember('e2e-membros', t, rows)
  }

  // e2e-galeria
  t = await plain('e2e-galeria', 'E2E Galeria', [
    { name: 'Titulo', type: 'TEXT_SHORT' },
    { name: 'Descricao', type: 'TEXT_LONG' },
    { name: 'Capa', type: 'FILE' },
  ])
  if (t) {
    await put('e2e-galeria', 'RESTRICTED', { style: 'GALLERY' })
    remember('e2e-galeria', t, await fillRows(A, t, 6, ctx))
  }

  // Styles by template
  const templates: Array<[string, string, string, string, Preset]> = [
    ['e2e-card', 'CARDS_TEMPLATE', 'E2E Card', 'CARD', 'RESTRICTED'],
    ['e2e-mosaico', 'MOSAIC_TEMPLATE', 'E2E Mosaico', 'MOSAIC', 'RESTRICTED'],
    [
      'e2e-documento',
      'DOCUMENT_TEMPLATE',
      'E2E Documento',
      'DOCUMENT',
      'RESTRICTED',
    ],
    ['e2e-kanban', 'KANBAN_TEMPLATE', 'E2E Kanban', 'KANBAN', 'OPEN'],
    ['e2e-gantt', 'KANBAN_TEMPLATE', 'E2E Gantt', 'GANTT', 'OPEN'],
    ['e2e-forum', 'FORUM_TEMPLATE', 'E2E Forum', 'FORUM', 'OPEN'],
    [
      'e2e-calendario',
      'CALENDAR_TEMPLATE',
      'E2E Calendario',
      'CALENDAR',
      'RESTRICTED',
    ],
  ]
  for (const [slug, template, name, style, preset] of templates) {
    const fresh = !(await tableExists(A, slug))
    let doc
    if (fresh) doc = await cloneTable(A, template, name)
    else doc = await getTable(A, slug)
    if (doc.slug !== slug)
      throw new Error(`clone ${template}: slug ${doc.slug} != ${slug}`)
    // The document template brings the `indice` (required CATEGORY) only with "Geral": 1.3 asks for
    // `Introducao > Visao geral; Referencia`, saved while the tree is not that.
    const emptyCategory = doc.fields.find(
      (f) =>
        f.type === 'CATEGORY' &&
        !f.category?.some((node) => node.id === 'introducao'),
    )
    if (emptyCategory) {
      const fd = await ok<Record<string, unknown>>(
        await A.get(`/tables/${slug}/fields/${emptyCategory._id}`),
      )
      for (const k of [
        '_id',
        'createdAt',
        'updatedAt',
        'slug',
        'native',
        'trashed',
        'trashedAt',
        '__v',
        'table',
        'workspace',
      ])
        delete fd[k]
      await ok(
        await A.put(`/tables/${slug}/fields/${emptyCategory._id}`, {
          data: {
            ...fd,
            category: [
              {
                id: 'introducao',
                label: 'Introdução',
                children: [
                  { id: 'visao-geral', label: 'Visão geral', children: [] },
                ],
              },
              { id: 'referencia', label: 'Referência', children: [] },
            ],
          },
        }),
      )
      doc = await getTable(A, slug)
    }
    if (
      slug === 'e2e-gantt' &&
      !doc.fields.some((f) => f.slug === 'depende-de')
    ) {
      const title = defined(
        doc.fields.find((f) => f.type === 'TEXT_SHORT' && !f.native),
      )
      await createField(A, slug, {
        name: 'Depende de',
        type: 'RELATIONSHIP',
        permissions: PUB3,
        relationship: {
          table: { _id: doc._id, slug },
          field: { _id: title._id, slug: title.slug },
          order: 'asc',
        },
      })
    }
    await put(slug, preset, { style })
    doc = await getTable(A, slug)
    const existing = await listRows(A, slug)
    const rows = existing.data.map((r) => r._id)
    rows.push(...(await fillRows(A, doc, Math.max(0, 6 - rows.length), ctx)))
    remember(slug, doc, rows)
  }

  // Permission and trash tables
  const simple: Array<
    [string, string, Preset, Array<Record<string, unknown>>, number]
  > = [
    [
      'e2e-publica',
      'E2E Publica',
      'PUBLIC',
      [
        { name: 'Titulo', type: 'TEXT_SHORT' },
        { name: 'Mensagem', type: 'TEXT_LONG' },
      ],
      3,
    ],
    [
      'e2e-pesquisa',
      'E2E Pesquisa',
      'SURVEY',
      [
        { name: 'Nome', type: 'TEXT_SHORT', required: true },
        { name: 'Opiniao', type: 'TEXT_LONG' },
      ],
      0,
    ],
    [
      'e2e-privada',
      'E2E Privada',
      'PRIVATE',
      [{ name: 'Titulo', type: 'TEXT_SHORT' }],
      2,
    ],
    [
      'e2e-lixeira',
      'E2E Lixeira',
      'RESTRICTED',
      [{ name: 'Titulo', type: 'TEXT_SHORT' }],
      5,
    ],
  ]
  for (const [slug, name, preset, fields, n] of simple) {
    t = await plain(slug, name, fields)
    if (!t) continue
    await put(slug, preset)
    const rows: Array<string> = []
    let first
    if (defined(fields[0]).name === 'Nome') first = 'nome'
    else first = 'titulo'
    for (let i = 1; i <= n; i++)
      rows.push((await rowA(slug, { [first]: `${name} ${i}` }))._id)
    remember(slug, t, rows)
  }

  // Second workspace: e2e-outro-privada with 3 records; outsider is a member there only.
  if (!(await tableExists(B, 'e2e-outro-privada')))
    await createTable(B, 'E2E Outro Privada')
  const tb = await getTable(B, 'e2e-outro-privada')
  if (!tb.fields.some((f) => f.slug === 'titulo'))
    await createField(B, tb.slug, {
      name: 'Titulo',
      type: 'TEXT_SHORT',
      permissions: PUB3,
    })
  if ((await listRows(B, tb.slug)).meta.total === 0) {
    const rows: Array<string> = []
    for (let i = 1; i <= 3; i++)
      rows.push(
        (
          await createRow(B, tb.slug, {
            nome: `Segredo do outro ${i}`,
            titulo: `Segredo do outro ${i}`,
          })
        )._id,
      )
    s.tables['e2e-outro-privada'] = { _id: tb._id, slug: tb.slug, rows }
    writeFileSync(SEED_FILE, JSON.stringify(s, null, 2))
  }

  await A.dispose()
  await B.dispose()
  return s
}
