import { Response } from 'undici'
import type { Mock } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { stores } from '#tests/stores-fixtures'
import { packagedTable } from '#tests/table-package-fixtures'

/**
 * The repository API harness. The `vi.mock` of `node:dns/promises` and `undici` stay
 * in each spec (they are hoisted per file); the fake catalog and the reset come from here.
 */

/** Base of the repository module routes. */
export const REPOSITORY = '/e/core/repository'

/** The central installation the consumer side points at. */
export const CENTRAL = 'https://central.example'

/**
 * No tables, fields, accounts or groups, and every Setting pointing the repository at
 * the central (`pointAtCentral`). Across every environment: outside a scope the collection only sees the
 * default one, and a spec that unmarks its environment as default kept its tables.
 */
export async function resetRepository(): Promise<void> {
  await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
  })
  await pointAtCentral()
}

/**
 * Every Setting, in every environment, points the repository at the central. The
 * environment of `createAuthenticatedUser` is born after the reset, and a Setting
 * (its own or the installation's) only on the first read, with the defaults: both are
 * created here already pointing at the central.
 */
export async function pointAtCentral(workspaceId?: string): Promise<void> {
  const central = { REPOSITORY_ENABLED: true, REPOSITORY_URL: CENTRAL }
  await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
    await stores.settings.collection().updateMany({}, { $set: central })
    // The installation document too: a request without `X-Workspace` reads it.
    for (const workspace of [null, workspaceId ?? null]) {
      await stores.settings
        .collection()
        .updateOne(
          { workspace },
          { $set: central, $setOnInsert: { workspace } },
          { upsert: true },
        )
    }
  })
}

/** A package whose table carries server code in `beforeSave`. */
export function packageWithCode(): Record<string, unknown> {
  return {
    header: {
      version: '2.0',
      platform: 'lowcodejs',
      exportType: 'structure',
    },
    tables: [
      packagedTable({
        slug: 'app-tabela',
        name: 'App Tabela',
        structure: {
          methods: {
            onLoad: { code: null },
            beforeSave: { code: "require('fs').readFileSync('/etc/passwd')" },
            afterSave: { code: null },
          },
        },
      }),
    ],
    menus: [],
  }
}

/**
 * Replaces the network: the first call is the central's catalog, the second is the
 * package download. The `arquivoUrl` is what the test wants to vary.
 */
export function stubNetwork(
  fetchMock: Mock,
  arquivoUrl: string,
  pkg: Record<string, unknown> = packageWithCode(),
): void {
  fetchMock.mockImplementation(async (input: URL | string) => {
    const url = String(input)

    if (url.includes(`${REPOSITORY}/catalog`)) {
      return new Response(
        JSON.stringify({
          data: [
            {
              _id: 'app-1',
              nome: 'App',
              status: ['published'],
              arquivo: [{ url: arquivoUrl, originalName: 'p.json', size: 1 }],
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }

    return new Response(JSON.stringify(pkg), { status: 200 })
  })
}
