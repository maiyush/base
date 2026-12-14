import type { Page } from '@playwright/test'

import { sidebarItem } from './base-ui'
import { expect } from './test'

/**
 * User helpers (USR-*): the privileged group the admin tries to assign, opening the list
 * and the list with the search in the URL.
 */
/**
 * The privileged group the admin tries to assign: MASTER when the list offers it,
 * otherwise the other privileged group.
 */
export const PRIVILEGED_PICK = {
  true: ['Master', /Master/],
  false: ['Admin', /Administrador/],
} satisfies Record<`${boolean}`, [string, RegExp]>

export async function openUsers(page: Page): Promise<void> {
  await page.goto('/tables')
  await sidebarItem(page, 'Usuários').first().click()
  await expect(page).toHaveURL(/\/users/)
  await expect(page.getByTestId('users-page')).toBeVisible()
}

/** List filtered by the search (URL), as the "Nome" filter writes it. */
export async function gotoUsersSearch(
  page: Page,
  search: string,
  extra = '',
): Promise<void> {
  await page.goto(`/users?search=${encodeURIComponent(search)}${extra}`)
  await expect(page.getByTestId('data-table')).toBeVisible()
}
