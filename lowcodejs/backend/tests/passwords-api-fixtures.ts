import supertest from 'supertest'
import { expect } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import { createAuthenticatedUserInGroup } from '#tests/auth-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

/** Base of the vault channel routes. */
export const CHANNELS = '/e/apps/passwords/channels'

/** A well-formed id that does not exist. */
export const MISSING_ID = '507f1f77bcf86cd799439011'

/**
 * Empty vault, accounts and groups deleted and the module on: the `apps` package
 * is born off and, without this, every route would answer 404.
 */
export async function resetVault(): Promise<void> {
  await stores.users.collection().deleteMany({})
  await stores.userGroups.collection().deleteMany({})
  await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
    await stores.extensionWorkspaceStates.collection().deleteMany({})
    await stores.passwordChannels.collection().deleteMany({})
    await stores.passwordEntries.collection().deleteMany({})
  })
  await setExtensionEnabled({ pkg: 'apps', extensionId: 'passwords' })
}

/** A regular account with the vault capability and no channel. */
export async function vaultUser(
  slug: string,
): Promise<Awaited<ReturnType<typeof createAuthenticatedUserInGroup>>> {
  return createAuthenticatedUserInGroup({
    groupSlug: slug,
    groupName: slug,
    permissionSlugs: ['USE_PASSWORD_VAULT'],
    email: `${slug}@lowcodejs.test`,
  })
}

/** Creates a channel and returns the response body (201 checked). */
export async function createChannel(
  cookies: string[],
  body: Record<string, unknown>,
): Promise<{ _id: string; [key: string]: unknown }> {
  const response = await supertest(kernel.server)
    .post(CHANNELS)
    .set('Cookie', cookies)
    .send(body)
  expect(response.statusCode).toBe(201)
  return response.body
}

/** Creates an entry in the channel and returns the response body (201 checked). */
export async function createEntry(
  cookies: string[],
  channelId: string,
  body: Record<string, unknown> = { title: 'DB', secret: 'p@ss' },
): Promise<{ _id: string; [key: string]: unknown }> {
  const response = await supertest(kernel.server)
    .post(`${CHANNELS}/${channelId}/entries`)
    .set('Cookie', cookies)
    .send(body)
  expect(response.statusCode).toBe(201)
  return response.body
}
