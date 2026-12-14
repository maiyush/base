import { statePath } from './support/actors'
import { createRow, getTable, listRows, master } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  clientNav,
  exerciseDialogClose,
  expectToast,
  force500,
  toast,
  waitApi,
} from './support/base-ui'
import { typed } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import {
  configItem,
  dropTable,
  monacoReady,
  monacoText,
  openTable,
  scratchTable,
  setMonaco,
  typeInMonaco,
} from './support/tables'
import { expect, test } from './support/test'

// Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
// findings measured in tests/cross; here they are noise for the test measuring its own flow.
test.beforeEach(({ errors }) => {
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * TBL-09 (docs/USER-FLOWS.md 2.12) — table methods `/tables/:slug/methods`
 * (`$slug/-components/methods.tsx` + `methods-form.tsx` + `field-code-editor.tsx` +
 * `code-editor/*`). The `routes/_private/tables/$slug/-components/methods.tsx` form has no form
 * `data-testid` (only the `methods-form` div).
 * Monaco comes from the app bundle (`lib/monaco-local.ts`), no CDN: a missing editor is a failure.
 */
test.use({ storageState: statePath('master') })

// covers: F-TCFG-017 F-MTH-001 F-MTH-005 F-MTH-006 F-MTH-007 F-MTH-008 F-MTH-009 F-MTH-010 F-MTH-012 F-MTH-013
// covers: F-MTH-014 F-MTH-015 F-MTH-016 F-MTH-017 F-MTH-018 F-MTH-019 F-MTH-020
test('TBL-09 form routes/_private/tables/$slug/-components/methods.tsx: beforeSave saved, reopened and applied', async ({
  page,
  errors,
  a11y,
}) => {
  // Monaco worker coming from the CDN (cross-origin) is aborted by the browser: environment, not the screen.
  const api = await master()
  const t = await scratchTable(api, 'E2E Metodos', [
    { name: 'Situacao', type: 'TEXT_SHORT', format: 'ALPHA_NUMERIC' },
  ])
  try {
    await openTable(page, t.slug)
    await configItem(page, 'Métodos')
    await expect(page).toHaveURL(new RegExp(`/tables/${t.slug}/methods`))
    await expect(page.getByTestId('methods-page')).toBeVisible()
    await expect.soft(page.getByText('Métodos da tabela')).toBeVisible()
    await expect
      .soft(page.getByText('Configure scripts JavaScript que serão executados'))
      .toBeVisible()
    for (const tab of ['Ao Carregar', 'Antes de Salvar', 'Após Salvar'])
      await expect.soft(page.getByRole('tab', { name: tab })).toBeVisible()
    await a11y('table-methods')

    await monacoReady(page)
    // Empty: the editor shows the IIFE template, but the form value stays empty.
    expect.soft(await monacoText(page)).toContain('Escreva seu codigo aqui')
    await expect
      .soft(
        page.getByText('Executado quando o formulário é carregado.').first(),
      )
      .toBeVisible()

    await page.getByRole('tab', { name: 'Antes de Salvar' }).click()
    await expect
      .soft(page.getByText('Executado antes de salvar o registro.').first())
      .toBeVisible()
    await expect(page.locator('.monaco-editor').first()).toBeVisible({
      timeout: 30_000,
    })
    const code =
      "(async () => {\n  /* e2e */\n  field.set('situacao', 'automatico');\n})();"
    await setMonaco(page, code)
    await expect
      .soft(page.getByText('O código deve estar no formato IIFE'))
      .toHaveCount(0)
    // IntelliSense: slug suggestion when typing quotes inside field.get(.
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Enter')
    await page.keyboard.type("field.get('")
    await page.keyboard.press('Control+Space')
    await expect
      .soft(
        page
          .locator('.monaco-editor .suggest-widget')
          .getByText('situacao')
          .first(),
      )
      .toBeVisible({ timeout: 10_000 })
    await page.keyboard.press('Escape')
    await setMonaco(page, code)

    // Hook tutorial: Dialog with API / Exemplos / Campos tabs.
    const info = page.getByTestId('code-editor-info-btn').first()
    await exerciseDialogClose(
      page,
      () => info.click(),
      /Tutorial - Antes de Salvar/,
      { cancel: null },
    )
    await info.click()
    const modal = page.getByTestId('code-editor-info-modal')
    await expect(modal).toBeVisible()
    await expect
      .soft(modal)
      .toContainText(
        'Executado antes de salvar o registro no banco de dados. Pode bloquear o salvamento.',
      )
    await expect
      .soft(modal.getByText('API field - Manipulação de Campos'))
      .toBeVisible()
    await modal.getByRole('tab', { name: 'Exemplos' }).click()
    await expect
      .soft(modal.getByText('Validar e-mail obrigatório'))
      .toBeVisible()
    await modal.getByRole('tab', { name: 'Campos' }).click()
    await expect.soft(modal.getByText('Campos desta Tabela')).toBeVisible()
    await expect
      .soft(modal.getByText("field.get('situacao')").first())
      .toBeVisible()
    await page.keyboard.press('Escape')
    await expect(modal).toBeHidden()

    const put = waitApi(page, 'PUT', new RegExp(`/tables/${t.slug}$`))
    await page.getByTestId('methods-submit-btn').click()
    const res = await put
    expect(res.status()).toBeLessThan(300)
    const body = typed<{
      methods: {
        beforeSave: { code: string | null }
        onLoad: { code: string | null }
      }
    }>(res.request().postDataJSON())
    expect.soft(body.methods.beforeSave.code).toContain('e2e')
    expect
      .soft(body.methods.onLoad.code, 'aba nao editada foi com o template')
      .toBeNull()
    await expectToast(page, 'info', 'Métodos atualizados')
    await expect(page).toHaveURL(new RegExp(`/tables/${t.slug}/methods`))

    // Reopening shows the saved code.
    await page.reload()
    await waitHydrated(page)
    await page.getByRole('tab', { name: 'Antes de Salvar' }).click()
    await expect(page.locator('.monaco-editor').first()).toBeVisible({
      timeout: 40_000,
    })
    await expect
      .soft(page.locator('.monaco-editor .view-lines').first())
      .toContainText('e2e')
    const saved = await getTable(api, t.slug)
    expect
      .soft(saved.methods?.beforeSave?.code)
      .toContain("field.set('situacao'")

    // Effect: saving a record applies the beforeSave.
    const row = await createRow(api, t.slug, { nome: 'Registro metodo' })
    const rows = await listRows(api, t.slug)
    const got = rows.data.find((r) => r._id === row._id)
    expect
      .soft(got?.situacao, 'beforeSave nao alterou o campo ao salvar registro')
      .toBe('automatico')

    // Back (arrow) -> /tables/<slug>.
    await page.getByRole('button', { name: 'Voltar' }).first().click()
    await expect.soft(page).toHaveURL(new RegExp(`/tables/${t.slug}(\\?|$)`))
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-MTH-011
test('TBL-09a code outside the IIFE format: warning under the editor and no PUT', async ({
  page,
  errors,
}) => {
  // Monaco worker coming from the CDN (cross-origin) is aborted by the browser: environment, not the screen.
  const api = await master()
  const t = await scratchTable(api, 'E2E MetIIFE')
  try {
    await page.goto(`/tables/${t.slug}/methods`)
    await waitHydrated(page)
    await monacoReady(page)
    // Empty: the three hooks are optional; submitting without code saves null, without an error message.
    const empty = waitApi(page, 'PUT', new RegExp(`/tables/${t.slug}$`))
    await page.getByTestId('methods-submit-btn').click()
    const e = await empty
    expect.soft(e.status(), 'enviar os metodos vazios').toBeLessThan(300)
    const eb = typed<{ methods: Record<string, { code: string | null }> }>(
      e.request().postDataJSON(),
    )
    for (const k of ['onLoad', 'beforeSave', 'afterSave'])
      expect.soft(eb.methods[k]?.code ?? null, `${k} vazio`).toBeNull()
    await expect.soft(page.locator('[data-slot="field-error"]')).toHaveCount(0)
    await expectToast(page, 'info', 'Métodos atualizados')
    await typeInMonaco(page, 'console.log(1)')
    await expect
      .soft(
        page
          .getByText(
            'O código deve estar no formato IIFE: (async () => { ... })();',
          )
          .first(),
      )
      .toBeVisible()
    let puts = 0
    page.on('request', (r) => {
      if (r.method() === 'PUT') puts += 1
    })
    await page.getByTestId('methods-submit-btn').click()
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(1000)
    expect.soft(puts).toBe(0)

    // 5xx: toast with "Tentar de novo".
    errors.allow({
      kind: 'http',
      status: 500,
      url: new RegExp(`/tables/${t.slug}`),
    })
    errors.allow({ kind: 'toast-error' })
    await setMonaco(page, '(async () => { /* ok */ })();')
    await force500(page, new RegExp(`^/tables/${t.slug}$`), 'PUT')
    await page.getByTestId('methods-submit-btn').click()
    await expect
      .soft(toast(page, 'error', 'Erro ao atualizar métodos').first())
      .toBeVisible()
    await expect
      .soft(
        page
          .locator('[data-sonner-toast]')
          .getByRole('button', { name: 'Tentar de novo' })
          .first(),
      )
      .toBeVisible()
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-09b error on an inactive tab: saving must show the reason', async ({
  page,
  errors,
}) => {
  // Monaco worker coming from the CDN (cross-origin) is aborted by the browser: environment, not the screen.
  const api = await master()
  const t = await scratchTable(api, 'E2E MetAba')
  try {
    await page.goto(`/tables/${t.slug}/methods`)
    await waitHydrated(page)
    await monacoReady(page)
    await typeInMonaco(page, 'invalido()')
    await page.getByRole('tab', { name: 'Após Salvar' }).click()
    let puts = 0
    page.on('request', (r) => {
      if (r.method() === 'PUT') puts += 1
    })
    await page.getByTestId('methods-submit-btn').click()
    const feedback = page
      .locator('[data-sonner-toast], [data-slot="field-error"]')
      .or(page.getByText('O código deve estar no formato IIFE'))
    // Anchor: the refusal feedback below; puts is read after it.
    await expect
      .soft(
        feedback.first(),
        'erro na aba inativa: salvar nao faz nada e nao diz por que',
      )
      .toBeVisible({ timeout: 5000 })
    expect.soft(puts).toBe(0)
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-MTH-002 F-MTH-003 F-MTH-004
test('TBL-09c skeleton, load error and "Acesso negado" (t-viewer) on the methods', async ({
  page,
  browser,
  errors,
}) => {
  // Monaco worker coming from the CDN (cross-origin) is aborted by the browser: environment, not the screen.
  const api = await master()
  const t = await scratchTable(api, 'E2E MetErro')
  errors.allow({
    kind: 'http',
    status: 500,
    url: new RegExp(`/tables/${t.slug}`),
  })
  errors.allow({ kind: 'error-screen' })
  errors.allow({ kind: 'console', text: /Error in route match|Erro forçado/ })
  try {
    // Client navigation from the list (without the detail in cache): slow table GET and then 500.
    await page.goto('/tables')
    await waitHydrated(page)
    await page.route(
      (u) => u.pathname === `/tables/${t.slug}`,
      async (r) => {
        if (r.request().method() !== 'GET') return r.fallback()
        await new Promise((res) => setTimeout(res, 4000))
        await r.fulfill({
          status: 500,
          json: {
            message: 'Erro forçado pelo teste',
            status: 500,
            code: 'E2E_FORCED',
          },
        })
      },
    )
    await clientNav(page, `/tables/${t.slug}/methods`)
    // FE-086: the methods route shows RoutePending ("Carregando…") while the loader runs.
    // `:visible`: React leaves an old `route-pending` in the DOM with display:none, and `.first()`
    // picked it and never the "Carregando…" that is on screen.
    const pending = page
      .locator(
        '[data-slot="route-pending"]:visible, [data-slot="skeleton"]:visible',
      )
      .first()
    await expect.soft(pending).toBeVisible({ timeout: 5000 })
    await expect
      .soft(
        page
          .getByText(
            /Erro ao buscar dados da tabela|Algo deu errado|Houve um problema/,
          )
          .first(),
      )
      .toBeVisible({ timeout: 30_000 })
  } finally {
    await dropTable(api, t.slug)
  }
  const ctx = await browser.newContext({ storageState: statePath('t-viewer') })
  const p2 = await ctx.newPage()
  try {
    await p2.goto('/tables/e2e-membros/methods')
    await waitHydrated(p2)
    // requireTableAction redirects to /tables before mounting.
    await expect
      .soft(
        p2.getByTestId('access-denied-page').or(p2.getByTestId('tables-page')),
      )
      .toBeVisible({ timeout: 30_000 })
    await expect.soft(p2.getByTestId('methods-submit-btn')).toHaveCount(0)
  } finally {
    await ctx.close()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
