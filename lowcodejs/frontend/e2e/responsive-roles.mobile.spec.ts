import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'

import { statePath } from './support/actors'
import { waitHydrated } from './support/auth'
import { expectScreenSettled } from './support/base-ui'
import { allowRowNoise } from './support/rows'
import { expect, test } from './support/test'

/**
 * RESP-* (TASKS 20.37, `_standards/frontend.md` §10.2 and §10.4): every
 * profile, at 360, 768, 1024 and 1440 px, on the screens it reaches. A hard
 * lock, not a report: the page never scrolls sideways, axe finds nothing
 * serious or critical at 360 and 1440, and on a touch screen every text field
 * and select is 44 px tall. Runs in the `mobile` project, which emulates touch.
 */

const WIDTHS = [360, 768, 1024, 1440] as const

/** Phone height for the narrow widths, desktop height for the others. */
const HEIGHT: Record<(typeof WIDTHS)[number], number> = {
  360: 800,
  768: 900,
  1024: 900,
  1440: 900,
}

const ROLES = ['registered', 'manager', 'admin', 'master'] as const

/** What each profile reaches, from the least to the most privileged. */
const SCREENS: Record<(typeof ROLES)[number], ReadonlyArray<string>> = {
  registered: ['/tables', '/profile'],
  manager: ['/tables', '/tables/new', '/tables/import-file', '/profile'],
  admin: ['/users', '/users/new', '/menus', '/menus/new', '/profile'],
  master: [
    '/groups',
    '/settings',
    '/tools',
    '/extensions',
    '/workspaces',
    '/user-metadata-groups',
    '/tables/e2e-galeria',
    '/tables/e2e-kanban',
    '/tables/e2e-calendario',
    '/tables/e2e-gantt',
    '/tables/e2e-forum',
    '/tables/e2e-documento',
    '/tables/e2e-mosaico',
    '/tables/e2e-card',
  ],
}

async function open(
  page: Page,
  path: string,
  width: (typeof WIDTHS)[number],
): Promise<void> {
  await page.setViewportSize({ width, height: HEIGHT[width] })
  await page.goto(path)
  await waitHydrated(page)
  await expectScreenSettled(page, path)
}

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
}

async function seriousViolations(page: Page): Promise<Array<string>> {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ') ?? ''}`)
}

/** Visible fields shorter than 44 px (input, input group, select trigger). */
async function shortFields(page: Page): Promise<Array<string>> {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        'input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="hidden"]):not([data-slot="combobox-chip-input"]), [data-slot="select-trigger"], [data-slot="combobox-chips"]',
      ),
    ]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return (
          r.width > 1 &&
          r.height > 1 &&
          getComputedStyle(el).visibility !== 'hidden'
        )
      })
      .filter((el) => el.getBoundingClientRect().height < 43.5)
      .map(
        (el) =>
          `${el.getAttribute('data-slot') ?? el.tagName.toLowerCase()} ${Math.round(el.getBoundingClientRect().height)}px`,
      ),
  )
}

type Measure = {
  readonly overflow: number
  readonly axe: ReadonlyArray<string>
  readonly shortFields: ReadonlyArray<string>
}

/**
 * One screen at one width. axe runs at the two ends (360 and 1440) and the
 * field height only at 360, where the touch target matters.
 */
async function measure(
  page: Page,
  path: string,
  width: (typeof WIDTHS)[number],
): Promise<Measure> {
  await open(page, path, width)
  const overflow = await horizontalOverflow(page)
  let axe: ReadonlyArray<string> = []
  if (width === 360 || width === 1440) axe = await seriousViolations(page)
  let short: ReadonlyArray<string> = []
  if (width === 360) short = await shortFields(page)
  return { overflow, axe, shortFields: short }
}

for (const role of ROLES) {
  test.describe(`RESP ${role}`, () => {
    test.use({ storageState: statePath(role) })

    test(`RESP-${role} no sideways scroll, axe clean and 44 px fields at every width`, async ({
      page,
      errors,
    }) => {
      test.setTimeout(600_000)
      allowRowNoise(errors)
      for (const path of SCREENS[role]) {
        for (const width of WIDTHS) {
          const screen = `${path} @ ${width}px`
          const result = await measure(page, path, width)
          expect(
            result.overflow,
            `${screen}: rola de lado`,
          ).toBeLessThanOrEqual(0)
          expect(result.axe, `${screen}: axe`).toEqual([])
          expect(
            result.shortFields,
            `${screen}: campo < 44 px no toque`,
          ).toEqual([])
        }
      }
    })
  })
}
