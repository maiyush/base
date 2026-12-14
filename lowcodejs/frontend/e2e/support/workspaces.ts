import { join } from 'node:path'

import type { Locator, Page } from '@playwright/test'

import { sidebarItem, waitApi } from './base-ui'
import { typed } from './narrow'
import { expect } from './test'

/**
 * Workspace helpers (WS-*): the fixture files, the workspace cookie, opening the list and
 * finding the row and the menu item of a workspace.
 */
// The same `e2e/fixtures-files/` as support/files.ts.
export const FILES = join(import.meta.dirname, '..', 'fixtures-files')

export async function cookieWs(page: Page): Promise<string | undefined> {
  const c = (await page.context().cookies()).find(
    (x) => x.name === 'activeWorkspaceSlug',
  )
  if (c) return decodeURIComponent(c.value)
  return undefined
}

/** Opens /workspaces through the side menu ("Ambientes", Sistema item). */
export async function openWorkspaces(page: Page): Promise<void> {
  await page.goto('/tables')
  await sidebarItem(page, 'Ambientes').first().click()
  await expect(page).toHaveURL(/\/workspaces$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Ambientes' }),
  ).toBeVisible()
}

/** The actions besides "Entrar" live in the row "..." menu: opens it and returns the item. */
export async function wsMenuItem(
  page: Page,
  row: Locator,
  name: string | RegExp,
): Promise<Locator> {
  await row.getByRole('button', { name: /^Mais ações de / }).click()
  return page.getByRole('menuitem', { name })
}

export function wsRow(page: Page, name: string): Locator {
  return page
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: new RegExp(`^${name}`) }) })
    .first()
}

export async function logoutFromSidebar(page: Page): Promise<void> {
  await page.getByTestId('sidebar-logout-btn').click()
  const out = waitApi(page, 'POST', /\/authentication\/sign-out$/)
  await page.getByTestId('sidebar-logout-confirm').click()
  const res = await out
  expect(res.status()).toBeLessThan(300)
  const body = typed<Record<string, unknown> | null>(
    res.request().postDataJSON(),
  )
  expect
    .soft(
      body === null || typeof body === 'object',
      'sign-out com corpo {} ou {all:true}',
    )
    .toBe(true)
  await expect(page.getByTestId('sign-in-page')).toBeVisible({
    timeout: 30_000,
  })
}

/** Counts the CONNECTs of the /notifications namespace and keeps each one's auth.workspace. */
export function trackNotificationSockets(page: Page): Array<string> {
  const connects: Array<string> = []
  page.on('websocket', (ws) =>
    ws.on('framesent', (f) => {
      if (
        typeof f.payload === 'string' &&
        f.payload.startsWith('40/notifications')
      )
        connects.push(f.payload)
    }),
  )
  // Before the upgrade Socket.IO talks over long-polling (default `io()` transports): the packets go in the
  // body of the `/socket.io/?EIO=` POST, separated by \x1e.
  page.on('request', (r) => {
    if (r.method() !== 'POST' || !r.url().includes('/socket.io/?EIO=')) return
    for (const p of (r.postData() ?? '').split('\x1e'))
      if (p.startsWith('40/notifications')) connects.push(p)
  })
  return connects
}
