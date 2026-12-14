import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * An extension route only answers with the extension active in the request environment
 * (`ExtensionActiveMiddleware`). Route: `GET /e/apps/dashboard/stats`.
 */
describe('ExtensionActiveMiddleware', () => {
  beforeEach(async () => {
    await TenantScope.runInInstallationScope(() =>
      stores.extensionWorkspaceStates.collection().deleteMany({}),
    )
  })

  it('404 EXTENSION_NOT_ACTIVE with the extension off', async () => {
    const { cookies } = await createAuthenticatedUser()
    await setExtensionEnabled({ extensionId: 'dashboard', enabled: false })

    const response = await supertest(kernel.server)
      .get('/e/apps/dashboard/stats')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('EXTENSION_NOT_ACTIVE')
  })

  it('lets through with the extension on', async () => {
    const { cookies } = await createAuthenticatedUser()
    await setExtensionEnabled({ extensionId: 'dashboard' })

    const response = await supertest(kernel.server)
      .get('/e/apps/dashboard/stats')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
  })
})

/**
 * The disabled tools in the API suite (TOOL-01..05): each route answers
 * 404 EXTENSION_NOT_ACTIVE to the administrator, and the account without the capability
 * keeps getting its 403 first (the capability guard comes first).
 */
describe('ExtensionActiveMiddleware: ferramentas desligadas', () => {
  const MISSING = '507f1f77bcf86cd799439011'
  const BPM = '/tools/bpm-modeler'
  const DOC = '/tools/doc-transcription'

  beforeEach(async () => {
    await TenantScope.runInInstallationScope(() =>
      stores.extensionWorkspaceStates.collection().deleteMany({}),
    )
  })

  type Route = ['get' | 'post' | 'put' | 'patch' | 'delete', string, object?]

  const TOOLS: Array<[string, Route[]]> = [
    [
      'clone-table',
      [
        [
          'post',
          '/tools/clone-table',
          { baseTableId: 'CARDS_TEMPLATE', name: 'Off' },
        ],
      ],
    ],
    [
      'tables-import-export',
      [
        [
          'post',
          '/tools/export-table',
          { slug: 'qualquer', exportType: 'structure' },
        ],
        ['post', '/tools/import-table', { fileContent: {} }],
      ],
    ],
    [
      'generate-test-data',
      [
        [
          'post',
          '/tools/generate-test-data',
          { tableId: MISSING, quantity: 1 },
        ],
        [
          'post',
          '/tools/generate-test-data/estimate',
          { tableId: MISSING, quantity: 1 },
        ],
        ['get', '/tools/generate-test-data/status/x'],
      ],
    ],
    [
      'bpm-modeler',
      [
        ['get', BPM],
        ['post', BPM, { title: 't', xml: 'x' }],
        ['get', `${BPM}/${MISSING}`],
        ['put', `${BPM}/${MISSING}`, { title: 't', xml: 'x' }],
        ['delete', `${BPM}/${MISSING}`],
        ['post', `${BPM}/${MISSING}/analyze`],
        ['post', `${BPM}/${MISSING}/apply`, { rows: [] }],
        ['patch', `${BPM}/${MISSING}/restore`],
        ['post', `${BPM}/${MISSING}/suggest`],
        ['patch', `${BPM}/${MISSING}/trash`],
      ],
    ],
    [
      'doc-transcription',
      [
        ['get', `${DOC}/config`],
        ['patch', `${DOC}/config`, { model: 'x' }],
        ['post', `${DOC}/transcribe`, { documentTypeId: 'rg' }],
      ],
    ],
  ]

  async function call(
    cookies: string[],
    [method, path, body]: Route,
  ): Promise<string> {
    const agent = supertest(kernel.server)
    const response = await agent[method](path).set('Cookie', cookies).send(body)
    return `${response.statusCode} ${response.body.code}`
  }

  it('each route of a disabled tool answers 404; without the capability, 403 first', async () => {
    const { cookies } = await createAuthenticatedUser()
    const common = await createAuthenticatedUserInGroup({
      groupSlug: 'ferramenta-nenhuma',
      groupName: 'Comum',
      permissionSlugs: [],
      email: 'ferramenta-nenhuma@lowcodejs.test',
    })
    for (const [extensionId] of TOOLS) {
      await setExtensionEnabled({ extensionId, enabled: false })
    }

    for (const [extensionId, routes] of TOOLS) {
      for (const route of routes) {
        expect(await call(cookies, route), `${extensionId} ${route[1]}`).toBe(
          '404 EXTENSION_NOT_ACTIVE',
        )
      }
      const [first] = routes
      if (first) {
        expect(await call(common.cookies, first), extensionId).toBe(
          '403 FORBIDDEN',
        )
      }
    }
  })
})
