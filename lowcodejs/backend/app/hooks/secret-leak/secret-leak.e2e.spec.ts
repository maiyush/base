import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { addRow, provisionTable } from '#tests/table-api-fixtures'
import {
  publicPermissions,
  seedKanbanTable,
  seedTable,
} from '#tests/table-seed-fixtures'

const SECRET_KEYS = [
  'password',
  'tokenHash',
  'refreshToken',
  'accessToken',
  'apiKey',
  'STORAGE_SECRET_KEY',
  'STORAGE_ACCESS_KEY',
  'EMAIL_PROVIDER_PASSWORD',
  'OPENAI_API_KEY',
  'LLM_API_KEY',
  'MCP_SERVER_TOKEN',
]

/** What secret shows up in the text: hash, key with a value, planted literal. */
function secretsIn(where: string, text: string, planted: string[]): string[] {
  const found: string[] = []
  if (/\$2[aby]\$\d\d\$|\$argon2/.test(text)) found.push(`${where}: hash`)
  for (const key of SECRET_KEYS) {
    const match = text.match(
      new RegExp(`"${key}"\\s*:\\s*"(?!\\[redacted\\]"|•+")([^"]+)"`),
    )
    if (match) found.push(`${where}: ${key}`)
  }
  for (const literal of planted)
    if (text.includes(literal)) found.push(`${where}: ${literal}`)
  if (/lcj_[A-Za-z0-9_-]{10,}/.test(text)) found.push(`${where}: lcj_`)
  return found
}

/**
 * No read returns a secret in the API suite (X-06): password hash,
 * API key with a value, the transcriber key and the agent secret do not
 * show up in any of the main reads, for MASTER, for the regular
 * account or for the visitor; the embedded user reference carries only `_id`,
 * `name` and `email`, and the public table does not show the owner e-mail to the
 * visitor.
 */
describe('E2E nenhum segredo vaza', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.aiAccesses.collection().deleteMany({})
    await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.docTranscriptionConfigs.collection().deleteMany({}),
    )
  })

  it('sweep of the main reads', async () => {
    const master = await createAuthenticatedUser()
    const common = await createAuthenticatedUserInGroup({
      groupSlug: 'varredura',
      groupName: 'Comum',
      permissionSlugs: ['VIEW_TABLE', 'VIEW_ROW'],
      email: 'varredura@lowcodejs.test',
    })
    const table = await provisionTable(master.cookies, 'Varrida')
    await addRow(master.cookies, table.slug, { nome: 'linha' })
    await seedKanbanTable(master.user._id)
    const credential = await supertest(kernel.server)
      .post('/tables/quadro/ai-access')
      .set('Cookie', master.cookies)
      .send({ label: 'agente' })
    await supertest(kernel.server)
      .patch('/tools/doc-transcription/config')
      .set('Cookie', master.cookies)
      .send({
        apiUrl: 'https://api.exemplo.com/t',
        apiKey: 'chave-plantada-k123',
      })
    const reads: Array<[string[], string]> = [
      [master.cookies, '/users/paginated?perPage=100'],
      [master.cookies, `/users/${common.user._id}`],
      [common.cookies, '/profile'],
      [master.cookies, '/setting'],
      [[], '/setting/public'],
      [master.cookies, `/tables/${table.slug}`],
      [master.cookies, `/tables/${table.slug}/rows/paginated`],
      [master.cookies, '/tables/quadro/ai-access'],
      [master.cookies, '/extensions'],
      [master.cookies, '/logs/paginated?perPage=100'],
      [master.cookies, '/error-logs/paginated?perPage=100'],
      [master.cookies, '/workspaces'],
      [master.cookies, '/authentication/accounts'],
      [master.cookies, '/user-group'],
      [master.cookies, '/menu'],
      [master.cookies, '/tools/doc-transcription/config'],
      [common.cookies, '/notifications/paginated'],
    ]
    const found: string[] = []

    for (const [cookies, path] of reads) {
      const response = await supertest(kernel.server)
        .get(path)
        .set('Cookie', cookies)
      found.push(
        ...secretsIn(path, response.text, [
          'chave-plantada-k123',
          String(credential.body.secret),
        ]),
      )
    }

    expect(credential.statusCode).toBe(201)
    expect(found).toEqual([])
  })

  it('the embedded user reference carries only _id, name and email', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Referencia')
    const row = await addRow(cookies, table.slug, { nome: 'x' })

    const shown = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/${row}`)
      .set('Cookie', cookies)

    expect(Object.keys(shown.body.creator).sort()).toEqual([
      '_id',
      'email',
      'name',
    ])
  })

  it('a public table does not show the owner e-mail to the visitor', async () => {
    const { user } = await createAuthenticatedUser()
    await seedTable({
      owner: user._id,
      slug: 'publica-dono',
      permissions: publicPermissions(TABLE_PERMISSION.VIEW_TABLE),
    })

    const shown = await supertest(kernel.server).get('/tables/publica-dono')

    expect(shown.statusCode).toBe(200)
    expect(shown.body.owner?.email).toBeUndefined()
    expect(shown.text).not.toContain(user.email)
  })
})
