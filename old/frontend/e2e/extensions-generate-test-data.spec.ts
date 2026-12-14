import { statePath } from './support/actors'
import { disposableUser } from './support/admin'
import { listRows, master } from './support/api'
import { waitHydrated } from './support/auth'
import { countRequests, expectToast, waitApi } from './support/base-ui'
import {
  openTool,
  pickTable,
  setEnabled,
  withExtension,
} from './support/extensions'
import { allowRowNoise, drop, scratch } from './support/rows'
import { expect, test } from './support/test'

/**
 * TOOL-04 (docs/USER-FLOWS.md 2.17) — `/tools/core/generate-test-data`
 * (`extensions/core/tools/generate-test-data/index.tsx`). Runs on a disposable table (a copy
 * with the `e2e-todos-campos` fields is not needed: the generator covers the table types).
 */
test.use({ storageState: statePath('master') })

// covers: F-TOOL-033 F-TOOL-034 F-TOOL-035 F-TOOL-036 F-TOOL-037 F-TOOL-038 F-TOOL-039
test('TOOL-04 estimate and generate 200 records with progress by polling', async ({
  page,
  errors,
  a11y,
}) => {
  test.setTimeout(240_000)
  allowRowNoise(errors)
  const api = await master()
  const restore = await withExtension(api, 'generate-test-data')
  const t = await scratch(api, 'Gerar', [
    { name: 'Codigo', type: 'TEXT_SHORT' },
    { name: 'Obs', type: 'TEXT_LONG' },
    { name: 'Quando', type: 'DATE', format: 'dd/MM/yyyy' },
  ])
  try {
    await openTool(page, 'Gerador de Dados de Teste', 'tool-generate-test-data')
    const tool = page.getByTestId('tool-generate-test-data')
    await expect.soft(tool).toContainText('Gerador de Registros para Teste')
    await expect
      .soft(tool)
      .toContainText('Insere registros fictícios em massa numa tabela')
    await a11y('tool-generate-test-data')
    const estimate = page.getByTestId('estimate-test-data-btn')
    await expect.soft(estimate, 'sem tabela nao estima').toBeDisabled()
    const qty = tool.locator('#gen-quantity')
    await expect.soft(qty).toHaveValue('100')

    await pickTable(page, tool.locator('#generate-test-data-table'), t.name)
    // The quantity is a Base UI NumberField with min 1: a typed 0 clamps to 1 on blur, so
    // there is no invalid quantity left to send.
    await qty.fill('0')
    await qty.blur()
    await expect.soft(qty).toHaveValue('1')
    await qty.fill('200')

    const r1 = waitApi(page, 'POST', /\/tools\/generate-test-data\/estimate$/)
    await estimate.click()
    const e1 = await r1
    expect(e1.status()).toBeLessThan(300)
    expect
      .soft(e1.request().postDataJSON())
      .toEqual({ tableId: t._id, quantity: 200 })
    const box = page.getByTestId('generate-test-data-estimate')
    await expect(box).toBeVisible()
    for (const label of [
      'Estimativa',
      'Tamanho por linha',
      'Inseridos de verdade',
      'Simulados',
    ])
      await expect.soft(box.getByText(label, { exact: true })).toBeVisible()
    await expect
      .soft(estimate, '"Estimar" some com a estimativa')
      .toHaveCount(0)

    // Changing the quantity clears the estimate.
    await qty.fill('201')
    await expect.soft(box).toHaveCount(0)
    await qty.fill('200')
    await page.getByTestId('estimate-test-data-btn').click()
    await expect(box).toBeVisible()

    const polls = countRequests(
      page,
      'GET',
      /\/tools\/generate-test-data\/status\/[^/]+$/,
    )
    const r2 = waitApi(page, 'POST', /\/tools\/generate-test-data$/)
    await page.getByTestId('generate-test-data-btn').click()
    const g = await r2
    expect(g.status()).toBeLessThan(300)
    expect
      .soft(g.request().postDataJSON())
      .toEqual({ tableId: t._id, quantity: 200 })
    await expect
      .soft(
        tool
          .getByText(/Iniciando\.\.\.|Gerando registros\.\.\.|Concluído/)
          .first(),
      )
      .toBeVisible()
    await expect(tool.getByText('Concluído')).toBeVisible({ timeout: 120_000 })
    await expect.soft(tool.getByText('100%')).toBeVisible()
    await expect.soft(tool.getByText(/200 processados/)).toBeVisible()
    await expect.soft(tool.getByText(/200 no total/)).toBeVisible()
    await expectToast(page, 'success', 'Geração concluída')
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: '200 registros gerados.',
        }),
      )
      .toBeVisible()
    expect.soft(polls(), 'polling de status').toBeGreaterThan(0)
    const total = (await listRows(api, t.slug)).meta.total
    expect
      .soft(total, 'a tabela tem +200 (ou o teto real da estimativa)')
      .toBeGreaterThan(0)
    expect.soft(total).toBeLessThanOrEqual(200)
  } finally {
    await drop(api, t.slug)
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TOOL-033 F-TOOL-036 F-TOOL-038 F-TOOL-039
test('TOOL-04a tool disabled ("Ferramenta inativa"), job failure and no capability', async ({
  page,
  browser,
  errors,
}) => {
  test.setTimeout(180_000)
  allowRowNoise(errors)
  errors.allow({
    kind: 'http',
    status: 403,
    url: /\/tools\/generate-test-data/,
  })
  errors.allow({
    kind: 'http',
    status: 400,
    url: /\/tools\/generate-test-data/,
  })
  errors.allow({
    kind: 'http',
    status: 404,
    url: /\/tools\/generate-test-data/,
  })
  errors.allow({
    kind: 'toast-error',
    text: /Ferramenta inativa|Falha na geração/,
  })
  const api = await master()
  const restore = await withExtension(api, 'generate-test-data')
  const t = await scratch(api, 'GerarNeg')
  const user = await disposableUser(['MANAGE_TOOLS'])
  const ctx = await browser.newContext({ storageState: user.state })
  try {
    await page.goto('/tools/core/generate-test-data')
    await waitHydrated(page)
    const tool = page.getByTestId('tool-generate-test-data')
    await expect(tool).toBeVisible({ timeout: 30_000 })
    await pickTable(page, tool.locator('#generate-test-data-table'), t.name)
    await tool.locator('#gen-quantity').fill('5')

    // Disabled: the screen opens but the API rejects.
    await setEnabled(api, 'generate-test-data', false)
    await page.getByTestId('estimate-test-data-btn').click()
    await expect
      .soft(
        page.locator('[data-sonner-toast]', { hasText: 'Ferramenta inativa' }),
      )
      .toBeVisible()
    await setEnabled(api, 'generate-test-data', true)

    // Failing job: "Falhou" + "Falha na geração" toast (simulated status).
    await page.route(/\/tools\/generate-test-data\/status\/[^/]+$/, (r) =>
      r.fulfill({
        json: {
          jobId: 'x',
          status: 'failed',
          processed: 1,
          total: 5,
          percentage: 20,
          error: 'Erro simulado E2E',
        },
      }),
    )
    await page.getByTestId('estimate-test-data-btn').click()
    await expect(page.getByTestId('generate-test-data-estimate')).toBeVisible()
    await page.getByTestId('generate-test-data-btn').click()
    await expect.soft(tool.getByText('Falhou')).toBeVisible({ timeout: 20_000 })
    await expect
      .soft(
        page.locator('[data-sonner-toast]', { hasText: 'Falha na geração' }),
      )
      .toBeVisible()
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    // Without USE_TEST_DATA_GENERATOR: "Acesso negado".
    const p = await ctx.newPage()
    await p.goto('/tools/core/generate-test-data')
    await waitHydrated(p)
    await expect
      .soft(p.getByTestId('access-denied-page'))
      .toBeVisible({ timeout: 30_000 })
  } finally {
    await ctx.close()
    await user.cleanup()
    await drop(api, t.slug)
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
