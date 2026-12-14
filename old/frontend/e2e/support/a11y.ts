import type { Locator, Page } from '@playwright/test'

import { waitHydrated } from './auth'
import { expect } from './test'

/** The page of the seeded e2e-todos-campos record, when the seed has it. */
export function rowPage(
  row: string | undefined,
  mode: 'view' | 'edit',
  label: string,
): Array<[string, string]> {
  if (!row) return []
  const detail = `/tables/e2e-todos-campos/row/${row}`
  if (mode === 'edit') return [[`${detail}/edit`, label]]
  return [[detail, label]]
}

/** The focused element has a visible indicator (outline or ring via box-shadow). */
export const focusVisible = (
  page: Page,
): Promise<{ tag: string; visible: boolean; label: string }> =>
  page.evaluate(() => {
    const el = document.activeElement
    if (!(el instanceof HTMLElement) || el === document.body)
      return { tag: 'body', visible: false, label: '' }
    const cs = getComputedStyle(el)
    const visible =
      (cs.outlineStyle !== 'none' && Number.parseFloat(cs.outlineWidth) > 0) ||
      (cs.boxShadow !== 'none' && cs.boxShadow !== '')
    return {
      tag: el.tagName.toLowerCase(),
      visible,
      label:
        el.getAttribute('aria-label') ??
        el.getAttribute('data-testid') ??
        el.textContent?.trim().slice(0, 30) ??
        '',
    }
  })

/** Tab until the element matching the selector is focused (max `n` presses). */
export async function tabTo(
  page: Page,
  selector: string,
  n = 40,
): Promise<boolean> {
  for (let i = 0; i < n; i++) {
    await page.keyboard.press('Tab')
    if (
      await page.evaluate(
        (s) => document.activeElement?.matches(s) ?? false,
        selector,
      )
    )
      return true
  }
  return false
}

/** Tab (or Shift+Tab) until focus lands on `loc` or inside it (max `n` presses). */
export async function tabToLoc(
  page: Page,
  loc: Locator,
  n = 80,
  key = 'Tab',
): Promise<boolean> {
  for (let i = 0; i < n; i++) {
    await page.keyboard.press(key)
    if (
      await loc
        .evaluate(
          (el) =>
            el === document.activeElement ||
            el.contains(document.activeElement),
        )
        .catch(() => false)
    )
      return true
  }
  return false
}

/**
 * Keyboard-only pass step: Tab to the element and check the focus ring. An element Tab does not
 * reach is an a11y finding (soft, with its name); focus goes through `focus()` only so the flow continues.
 */
export async function reach(
  page: Page,
  loc: Locator,
  name: string,
  n = 80,
): Promise<void> {
  await expect(loc, `${name} na tela`).toBeVisible({ timeout: 30_000 })
  const ok = await tabToLoc(page, loc, n)
  expect.soft(ok, `so teclado: Tab nao alcanca ${name}`).toBe(true)
  if (!ok) {
    await loc.focus()
    return
  }
  const f = await focusVisible(page)
  expect
    .soft(f.visible, `foco visivel em ${name} (${f.tag} "${f.label}")`)
    .toBe(true)
}

/** Reversible focus order: Shift+Tab leaves the element and Tab returns to it. */
export async function shiftTabRoundTrip(
  page: Page,
  loc: Locator,
  name: string,
): Promise<void> {
  const at = (): Promise<boolean> =>
    loc
      .evaluate(
        (el) =>
          el === document.activeElement || el.contains(document.activeElement),
      )
      .catch(() => false)
  await page.keyboard.press('Shift+Tab')
  const left = !(await at())
  await page.keyboard.press('Tab')
  expect
    .soft(
      left && (await at()),
      `ordem de foco: Shift+Tab e Tab voltam a ${name}`,
    )
    .toBe(true)
}

/** Enter on the focused element must navigate; otherwise it is a finding (soft) and the flow continues by URL. */
export async function enterNavigates(
  page: Page,
  url: RegExp,
  name: string,
  fallback: string,
): Promise<void> {
  await page.keyboard.press('Enter')
  const ok = await page.waitForURL(url, { timeout: 15_000 }).then(
    () => true,
    () => false,
  )
  expect.soft(ok, `so teclado: Enter em ${name} nao navega`).toBe(true)
  if (!ok) await page.goto(fallback)
  await waitHydrated(page)
}

/** Base UI combobox by keyboard only: types, waits for the option, arrow down and Enter. */
export async function keyboardCombo(
  page: Page,
  text: string,
  option: string | RegExp,
): Promise<void> {
  await page.keyboard.type(text)
  await expect(page.getByRole('option', { name: option }).first()).toBeVisible({
    timeout: 15_000,
  })
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
}

/**
 * Base UI select (not a combobox: no text input) by keyboard only: Enter opens the list, ArrowDown walks
 * the options until the highlighted one is `option`, Enter picks it. The trigger must already have focus.
 */
export async function keyboardSelect(
  page: Page,
  option: string,
  max = 12,
): Promise<void> {
  await page.keyboard.press('Enter')
  const target = page.getByRole('option', { name: option, exact: true })
  await expect(target).toBeVisible({ timeout: 15_000 })
  for (let i = 0; i < max; i++) {
    if ((await target.getAttribute('data-highlighted')) !== null) break
    await page.keyboard.press('ArrowDown')
  }
  await expect(
    target,
    `so teclado: ArrowDown alcanca "${option}"`,
  ).toHaveAttribute('data-highlighted', /.*/)
  await page.keyboard.press('Enter')
}

/** Presses Tab up to `presses` times; true if focus left `within` (dialog without a focus trap). */
export async function tabLeaves(
  page: Page,
  within: Locator,
  presses: number,
): Promise<boolean> {
  for (let i = 0; i < presses; i++) {
    await page.keyboard.press('Tab')
    if (!(await within.evaluate((d) => d.contains(document.activeElement))))
      return true
  }
  return false
}

/**
 * Tab to `target` (at most `presses` times) inside `within`: `reached` says whether it got there and
 * `leaked` whether any Tab took focus out of `within`.
 */
export async function tabWithin(
  page: Page,
  target: Locator,
  within: Locator,
  presses: number,
): Promise<{ reached: boolean; leaked: boolean }> {
  let reached = await target.evaluate((el) => el === document.activeElement)
  let leaked = false
  for (let i = 0; i < presses && !reached; i++) {
    await page.keyboard.press('Tab')
    reached = await target.evaluate((el) => el === document.activeElement)
    leaked =
      leaked ||
      !(await within.evaluate((d) => d.contains(document.activeElement)))
  }
  return { reached, leaked }
}

/**
 * Brings focus to "Enviar para lixeira" by keyboard. With the row menu open, goes down with the
 * arrows and returns whether it reached the item; when Enter opened the detail (the finding the test already
 * measured), continues through the detail button, where there is no menu to check.
 */
export async function trashByKeyboard(
  page: Page,
  item: Locator,
  menuOpened: boolean,
): Promise<boolean> {
  if (!menuOpened) {
    await expect(page).toHaveURL(/\/row\?/, { timeout: 15_000 })
    await waitHydrated(page)
    await reach(
      page,
      page.getByRole('button', { name: 'Enviar para lixeira' }),
      'botao "Enviar para lixeira" do detalhe',
    )
    return true
  }
  let onItem = false
  for (let i = 0; i < 10 && !onItem; i++) {
    onItem = await item
      .evaluate(
        (el) =>
          el === document.activeElement || el.hasAttribute('data-highlighted'),
      )
      .catch(() => false)
    if (!onItem) await page.keyboard.press('ArrowDown')
  }
  return onItem
}
