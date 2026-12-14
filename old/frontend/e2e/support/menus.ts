import type { APIRequestContext, Locator, Page } from '@playwright/test'

import { allMenus, destroyMenu } from './admin'
import type { MenuDoc } from './admin'
import { ok } from './api'
import { expect } from './test'

/**
 * Menus and pages helpers (MENU-*, docs/USER-FLOWS.md): cleanup of the E2E MB menus, menu
 * form fields, sorting and the list with the search in the URL.
 */
export const PREFIX = 'E2E MB'

export async function cleanupMenus(
  a: APIRequestContext,
  tag: string,
): Promise<void> {
  const list = await allMenus(a).catch((): Array<MenuDoc> => [])
  const mine = list.filter((m) => m.name.includes(tag))
  // Children before parents.
  for (const m of mine.filter((x) => x.parent)) await destroyMenu(a, m._id)
  for (const m of mine.filter((x) => !x.parent)) await destroyMenu(a, m._id)
  const trashed = await ok<{ data: Array<MenuDoc> }>(
    await a.get('/menu/paginated', {
      params: { trashed: 'true', search: tag, page: 1, perPage: 100 },
    }),
  ).catch((): { data: Array<MenuDoc> } => ({ data: [] }))
  for (const m of trashed.data)
    await a
      .delete('/menu/bulk-delete', { data: { ids: [m._id] } })
      .catch(() => null)
}

/** Real trigger (button/input) inside the duplicated `field-menu-*` wrapper (pitfall 0.9). */
export function inner(form: Locator, testId: string): Locator {
  return form.getByTestId(testId).locator('button, input').first()
}

export async function pickType(
  page: Page,
  form: Locator,
  type: string,
): Promise<void> {
  await inner(form, 'field-menu-type-select').click()
  await page.getByRole('option', { name: type, exact: true }).click()
}

/** Table combobox: only filters the tables already loaded (10 per page); "Carregar mais" until found. */
export async function pickMenuTable(
  page: Page,
  form: Locator,
  name: string,
): Promise<void> {
  const input = form.getByTestId('table-combobox-field').getByRole('combobox')
  await input.click()
  await input.fill(name)
  const opt = page.getByRole('option', { name: new RegExp(name) }).first()
  // `isVisible` does not wait (the timeout is ignored): the server search has a 300 ms debounce.
  const found = await opt.waitFor({ state: 'visible', timeout: 3_000 }).then(
    () => true,
    () => false,
  )
  expect
    .soft(
      found,
      `buscar "${name}" no combobox de tabela nao acha tabela fora da 1a pagina (table-combobox.tsx: sem busca no servidor)`,
    )
    .toBeTruthy()
  for (let i = 0; i < 30 && !(await opt.isVisible().catch(() => false)); i++) {
    const more = page.getByRole('button', { name: 'Carregar mais' })
    if (!(await more.isVisible().catch(() => false))) break
    const shown = await page.getByRole('option').count()
    await more.click()
    // Anchor: the next page arrived (more options) or the list ended (no button).
    await expect
      .poll(
        async () =>
          (await page.getByRole('option').count()) > shown ||
          !(await more.isVisible()),
      )
      .toBe(true)
  }
  await expect(opt).toBeVisible()
  await opt.click()
}

/**
 * Finding (reorder-dialog.tsx): the 1st click after a mouse drag closes the
 * dialog. The caller already recorded it in an `expect.soft`; here it only reopens at the root so the
 * rest of the flow continues.
 */
export async function reopenReorder(d: Locator, btn: Locator): Promise<void> {
  if (await d.isVisible()) return
  await btn.click()
  await d.getByRole('button', { name: 'Raiz' }).click()
}

/**
 * Keyboard plan B: the caller already recorded the failure in an `expect.soft`; without the new
 * order (B still after A), the mouse produces it so saving continues.
 */
export async function dragIfStillAfter(
  orderInDialog: () => Promise<number>,
  drag: () => Promise<void>,
): Promise<void> {
  if ((await orderInDialog()) >= 0) await drag()
}

/**
 * Restores the installation home page: the one before the test, or none (removes the
 * test menu mark) when there was none.
 */
export async function restoreInitialPage(
  master: APIRequestContext,
  previous: MenuDoc | undefined,
  mine: MenuDoc,
): Promise<void> {
  if (previous)
    await master.patch(`/menu/${previous._id}`, { data: { isInitial: true } })
  else await master.patch(`/menu/${mine._id}`, { data: { isInitial: false } })
}

export async function gotoMenusSearch(
  page: Page,
  search: string,
  extra = '',
): Promise<void> {
  await page.goto(`/menus?search=${encodeURIComponent(search)}${extra}`)
  // 30 s like waitHydrated: with a cold dev server hydration took over 10 s (MENU-04 flaky).
  await expect(page.getByTestId('data-table')).toBeVisible({ timeout: 30_000 })
}
