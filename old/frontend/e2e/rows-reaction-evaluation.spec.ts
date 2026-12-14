import { statePath } from './support/actors'
import { master } from './support/api'
import { waitHydrated } from './support/auth'
import { countRequests, waitApi } from './support/base-ui'
import { allowRowNoise, drop, listRow, reactTable } from './support/rows'
import { openTable } from './support/tables'
import { expect, test } from './support/test'

/**
 * ROW-07 (docs/USER-FLOWS.md 2.14) — reaction and evaluation on the list cell
 * (`TC/table-cells/table-row-reaction-cell.tsx`, `table-row-evaluation-cell.tsx`).
 * Disposable table with REACTION and EVALUATION.
 */
test.use({ storageState: statePath('master') })

// covers: F-CELL-012 F-CELL-013
test('ROW-07 reaction and evaluation update the cell without F5; average with two ratings', async ({
  page,
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await reactTable(api)
  try {
    await openTable(page, t.slug)
    const line = listRow(page, 'Avaliado')
    const reaction = line.getByTestId('reaction-cell')
    await expect(reaction).toBeVisible({ timeout: 20_000 })
    const like = reaction.getByRole('button').first()
    await expect.soft(like).toHaveText('0')
    const post = waitApi(page, 'POST', /\/rows\/[^/]+\/reaction$/)
    await like.click()
    const req = await post
    expect
      .soft(req.request().postDataJSON())
      .toEqual({ field: 'curtir', type: 'LIKE' })
    await expect.soft(like, 'contagem muda sem F5').toHaveText('1')
    await expect
      .soft(page, 'clique na reacao nao abre o registro')
      .toHaveURL(new RegExp(`/tables/${t.slug}(\\?|$)`))

    const evalCell = line.getByTestId('evaluation-cell')
    const ev = waitApi(page, 'POST', /\/rows\/[^/]+\/evaluation$/)
    await evalCell.getByRole('button', { name: 'Avaliar com nota 4' }).click()
    expect
      .soft((await ev).request().postDataJSON())
      .toEqual({ field: 'nota', value: 4 })
    await expect.soft(evalCell).toContainText('4,0')

    // Another user (with UPDATE_ROW) rates 2 → average 3.0.
    const ctx = await browser.newContext({ storageState: statePath('manager') })
    const other = await ctx.newPage()
    try {
      await other.goto(`/tables/${t.slug}`)
      await waitHydrated(other)
      const otherCell = other
        .getByTestId('table-list-view')
        .locator('tbody tr', { hasText: 'Avaliado' })
        .getByTestId('evaluation-cell')
      await expect(otherCell).toBeVisible({ timeout: 30_000 })
      const ev2 = other.waitForResponse((r) => /\/evaluation$/.test(r.url()))
      await otherCell
        .getByRole('button', { name: 'Avaliar com nota 2' })
        .click()
      expect
        .soft((await ev2).ok(), 'outro usuario com UPDATE_ROW avalia')
        .toBe(true)
      await expect.soft(otherCell).toContainText('3,0')
    } finally {
      await ctx.close()
    }
    await page.reload()
    await waitHydrated(page)
    await expect
      .soft(listRow(page, 'Avaliado').getByTestId('evaluation-cell'))
      .toContainText('3,0')
    await expect
      .soft(
        listRow(page, 'Avaliado')
          .getByTestId('reaction-cell')
          .getByRole('button')
          .first(),
      )
      .toHaveText('1')
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

test('ROW-07a fast double click on the reaction sends a single request', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await reactTable(api)
  try {
    await openTable(page, t.slug)
    const like = listRow(page, 'Outro')
      .getByTestId('reaction-cell')
      .getByRole('button')
      .first()
    await expect(like).toBeVisible({ timeout: 20_000 })
    const n = countRequests(page, 'POST', /\/reaction$/)
    const first = waitApi(page, 'POST', /\/reaction$/)
    await like.dblclick()
    // Both clicks went out before the first response: a second POST is already counted.
    await first
    expect.soft(n(), 'botao nao desabilita durante o pendente: 2 POST').toBe(1)
    expect
      .soft(errors.unexpected().filter((e) => e.kind !== 'dup-request'))
      .toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

test('ROW-07b evaluation hover shows the rating preview', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await reactTable(api)
  try {
    await openTable(page, t.slug)
    const cell = listRow(page, 'Outro').getByTestId('evaluation-cell')
    await expect(cell).toBeVisible({ timeout: 20_000 })
    await cell.getByRole('button', { name: 'Avaliar com nota 5' }).hover()
    const filled = await cell.locator('svg').evaluateAll(
      (els) =>
        els.filter((el) => {
          const f = getComputedStyle(el).fill
          return f !== 'none' && f !== '' && f !== 'rgba(0, 0, 0, 0)'
        }).length,
    )
    expect
      .soft(
        filled,
        'hover nao pinta as estrelas (table-row-evaluation-cell.tsx:161-175)',
      )
      .toBe(5)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

test('ROW-07c reaction buttons have an accessible name', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await reactTable(api)
  try {
    await openTable(page, t.slug)
    const cell = listRow(page, 'Outro').getByTestId('reaction-cell')
    await expect(cell).toBeVisible({ timeout: 20_000 })
    const names = await cell
      .getByRole('button')
      .evaluateAll((els) =>
        els.map((el) => el.getAttribute('aria-label') ?? ''),
      )
    expect
      .soft(
        names.every((n) => n.trim().length > 0),
        'botoes de reacao sem aria-label (so o numero)',
      )
      .toBe(true)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})
