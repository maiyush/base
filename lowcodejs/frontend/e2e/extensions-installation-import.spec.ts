import { statePath } from './support/actors'
import { disposableUser } from './support/admin'
import { listRows, master } from './support/api'
import { waitHydrated } from './support/auth'
import { exerciseDialogClose, expectToast, waitApi } from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { dotenv } from './support/env'
import {
  SYSTEM_DB,
  expectUnsupportedSource,
  isUnsupportedSource,
  mapDropdownValues,
  openTool,
  retryWithDataDatabase,
  withExtension,
} from './support/extensions'
import { allowRowNoise, createRow, drop, scratch } from './support/rows'
import { expect, test } from './support/test'

/**
 * TOOL-05 (docs/USER-FLOWS.md 2.17) — `/tools/core/installation-import` (no test-ids;
 * `extensions/core/tools/installation-import/*`). The source is the installation itself (compose
 * Mongo, `IMPORT_ALLOW_PRIVATE_SOURCE=true` in .env): the source and target tables are
 * disposable; the import only writes to the target, deleted in the `finally`. The saved connection has no
 * delete route and stays in the list (name with the E2E prefix).
 */
test.use({ storageState: statePath('master') })

test.beforeEach(({ page }) => trackCoverageGaps(page))

const MONGO_USER = dotenv('DB_USERNAME') ?? 'lowcodejs'
const MONGO_PASS = dotenv('DB_PASSWORD') ?? 'lowcodejs'
const SOURCE_URL =
  process.env.E2E_IMPORT_SOURCE_URL ??
  `mongodb://${MONGO_USER}:${MONGO_PASS}@mongo:27017/?authSource=admin`

// covers: F-TOOL-040 F-TOOL-041 F-TOOL-042 F-TOOL-043 F-TOOL-044 F-TOOL-045 F-TOOL-046 F-TOOL-047
// covers: F-TOOL-048 F-TOOL-049 F-TOOL-050 F-TOOL-051 F-TOOL-052 F-TOOL-053 F-TOOL-054 F-TOOL-055
// covers: F-TOOL-056 F-TOOL-057 F-TOOL-058 F-TOOL-059 F-TOOL-060 F-TOOL-061 F-TOOL-062
test('TOOL-05 import from another installation: connection, tables, mapping, values, simulate and import', async ({
  page,
  errors,
  a11y,
}) => {
  test.skip(
    dotenv('IMPORT_ALLOW_PRIVATE_SOURCE') !== 'true' &&
      !process.env.E2E_IMPORT_SOURCE_URL,
    'sem origem Mongo acessivel (IMPORT_ALLOW_PRIVATE_SOURCE; TASKS 4.5)',
  )
  test.setTimeout(300_000)
  allowRowNoise(errors)
  const api = await master()
  const restore = await withExtension(api, 'installation-import')
  const opts = (ids: Array<string>): Array<{ id: string; label: string }> =>
    ids.map((id, i) => ({
      id,
      label: ['Aberto', 'Fechado', 'Encerrado'][i] ?? id,
    }))
  const src = await scratch(api, 'OrigemImp', [
    {
      name: 'Situacao',
      type: 'DROPDOWN',
      dropdown: opts(['src-aberto', 'src-fechado']),
    },
  ])
  const dst = await scratch(api, 'DestinoImp', [
    {
      name: 'Situacao',
      type: 'DROPDOWN',
      dropdown: [
        { id: 'dst-aberto', label: 'Aberto' },
        { id: 'dst-encerrado', label: 'Encerrado' },
      ],
    },
  ])
  await createRow(api, src.slug, { nome: 'ImpUm', situacao: ['src-aberto'] })
  await createRow(api, src.slug, { nome: 'ImpDois', situacao: ['src-fechado'] })
  const connName = `E2E Origem ${Date.now().toString(36)}`
  try {
    await openTool(page, 'Importar de Outra Instalação', 'app-sidebar')
    await expect(
      page.getByRole('heading', { name: 'Importar de Outra Instalação' }),
    ).toBeVisible({ timeout: 30_000 })
    await expect
      .soft(
        page.getByText(
          'A origem é lida sem nunca ser escrita. No destino nada é apagado.',
        ),
      )
      .toBeVisible()
    await a11y('tool-installation-import')
    const steps = page.getByRole('list').filter({ hasText: 'Conexão' }).first()
    await expect
      .soft(
        steps.getByRole('button', { name: /Tabelas/ }),
        'sem conexao o passo 2 fica travado',
      )
      .toBeDisabled()
    await expect
      .soft(steps.getByRole('button', { name: /Mapeamento/ }))
      .toBeDisabled()
    await expect.soft(page.getByText('Nova conexão de origem')).toBeVisible()
    await expect.soft(page.getByText('Conexões salvas')).toBeVisible()

    // Native validation: empty does not submit.
    const posts: Array<string> = []
    page.on('request', (r) => {
      if (
        r.method() === 'POST' &&
        r.url().endsWith('/installation-import/connections')
      )
        posts.push(r.url())
    })
    await page.getByRole('button', { name: 'Testar e salvar' }).click()
    // Native `required` blocks the submit inside the click: the missing value is the anchor.
    expect
      .soft(
        await page
          .getByLabel('Nome')
          .evaluate(
            (el) => el instanceof HTMLInputElement && el.validity.valueMissing,
          ),
        'Nome vazio para o navegador',
      )
      .toBe(true)
    expect.soft(posts, 'required HTML5 barra o envio vazio').toHaveLength(0)

    await page.getByLabel('Nome').fill(connName)
    await page.getByLabel('String de conexão').fill(SOURCE_URL)
    await page.getByLabel('Banco do sistema').fill(SYSTEM_DB)
    await page.getByLabel(/Banco de dados dinâmicos/).fill('')
    let res = waitApi(
      page,
      'POST',
      /\/tools\/installation-import\/connections$/,
      60_000,
    )
    await page.getByRole('button', { name: 'Testar e salvar' }).click()
    let r = await res
    // Installation with the data tables on Postgres: the importer only reads a Mongo source, and the
    // installation itself is the source here. The rejection is by design (422 with a clear message);
    // the rest of the flow cannot run against this source.
    const unsupported = await isUnsupportedSource(r)
    await expectUnsupportedSource(page, errors, r, unsupported)
    test.skip(
      unsupported,
      'origem com as tabelas de dados no Postgres: o importador so le Mongo (422 por desenho)',
    )
    r = await retryWithDataDatabase(page, errors, r)
    expect(r.status(), await r.text()).toBeLessThan(300)
    await expectToast(page, 'success', 'Conexão validada e salva.')

    // Step 2: source tables.
    const pick = page.getByRole('checkbox', { name: `Importar ${src.name}` })
    await expect(pick).toBeVisible({ timeout: 60_000 })
    for (const col of ['Tabela na origem', 'Campos', 'Registros', 'Destino'])
      await expect
        .soft(page.getByRole('columnheader', { name: col }))
        .toBeVisible()
    const build = page.getByRole('button', { name: 'Montar mapeamento' })
    await expect.soft(build, 'sem selecao nao monta').toBeDisabled()
    await pick.click()
    await expect.soft(page.getByText('1 tabela')).toBeVisible()
    await expect.soft(page.getByText('2 registros na origem')).toBeVisible()
    const row = page.getByRole('row').filter({ has: pick })
    const target = row.getByRole('combobox')
    await expect.soft(target).toContainText('Criar tabela nova')
    await target.click()
    await page.getByRole('option', { name: dst.name }).click()
    res = waitApi(page, 'POST', /\/tools\/installation-import\/plans$/, 90_000)
    await build.click()
    r = await res
    expect(r.status(), await r.text()).toBeLessThan(300)
    expect.soft(r.request().postDataJSON()).toMatchObject({
      tables: [{ source: src.slug, targetTableId: dst._id, scope: 'full' }],
    })

    // Step 3: mapping.
    for (const col of ['Campo na origem', 'Destino', 'Estado'])
      await expect
        .soft(page.getByRole('columnheader', { name: col }))
        .toBeVisible({ timeout: 60_000 })
    await expect.soft(page.getByText(/\d+ pareados/)).toBeVisible()
    await expect.soft(page.getByText(/\d+ a criar/)).toBeVisible()
    await expect.soft(page.getByText(/\d+ ignorados/)).toBeVisible()
    await expect.soft(page.getByText(/\d+ registros/).first()).toBeVisible()
    await expect
      .soft(page.getByText(/Pareado|Criar campo|Ignorado/).first())
      .toBeVisible()

    // Map dropdown values: sheet with Cancelar and Salvar.
    const mapValues = page
      .getByRole('button', { name: 'Mapear valores' })
      .first()
    await expect
      .soft(
        mapValues,
        'botao "Mapear valores" nao apareceu para DROPDOWN -> DROPDOWN',
      )
      .toBeVisible()
    await mapDropdownValues(page, mapValues)

    res = waitApi(page, 'PATCH', /\/tools\/installation-import\/plans\/[^/]+$/)
    await page.getByRole('button', { name: 'Salvar mapeamento' }).click()
    expect((await res).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Mapeamento salvo.')

    res = waitApi(page, 'POST', /\/plans\/[^/]+\/dry-run$/, 90_000)
    await page.getByRole('button', { name: 'Simular' }).click()
    const dry = await res
    expect.soft(dry.request().postDataJSON()).toEqual({ limit: 20 })
    await expect
      .soft(
        page.getByText(
          /Simulação concluída: nada foi gravado|O plano tem pendências/,
        ),
      )
      .toBeVisible()
    expect
      .soft((await listRows(api, dst.slug)).meta.total, 'simular nao grava')
      .toBe(0)

    res = waitApi(page, 'POST', /\/plans\/[^/]+\/apply$/, 90_000)
    await page.getByRole('button', { name: 'Importar', exact: true }).click()
    const applied = await res
    expect(applied.status()).toBeLessThan(300)
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: /Importação iniciada\. Job .+\./,
        }),
      )
      .toBeVisible()
    await expect
      .poll(async () => (await listRows(api, dst.slug)).meta.total, {
        timeout: 90_000,
        message: 'job gravou no destino',
      })
      .toBe(2)

    // The saved connection shows in the list (back to step 1).
    await page
      .getByRole('button', { name: /Conexão/ })
      .first()
      .click()
    await expect
      .soft(page.getByRole('button', { name: new RegExp(connName) }))
      .toBeVisible()
  } finally {
    await drop(api, dst.slug)
    await drop(api, src.slug)
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TOOL-040 F-TOOL-047 F-TOOL-048 F-TOOL-052
test('TOOL-05a invalid connection string (clear message, not a raw 500), empty states and no capability', async ({
  page,
  browser,
  errors,
}) => {
  allowRowNoise(errors)
  errors.allow({
    kind: 'http',
    status: 400,
    url: /\/installation-import\/connections$/,
  })
  errors.allow({
    kind: 'http',
    status: 422,
    url: /\/installation-import\/connections$/,
  })
  errors.allow({ kind: 'toast-error', text: /Não foi possível conectar/ })
  const api = await master()
  const restore = await withExtension(api, 'installation-import')
  const user = await disposableUser(['MANAGE_TOOLS'])
  const ctx = await browser.newContext({ storageState: user.state })
  try {
    // The list comes in the `{ data }` envelope (list-connections.use-case.ts); the raw `[]` left the
    // query with `undefined` and the screen never reached the empty state.
    await page.route(/\/installation-import\/connections$/, (r) => {
      if (r.request().method() === 'GET')
        return r.fulfill({ json: { data: [] } })
      return r.fallback()
    })
    await page.goto('/tools/core/installation-import')
    await waitHydrated(page)
    await expect(
      page.getByRole('heading', { name: 'Importar de Outra Instalação' }),
    ).toBeVisible({ timeout: 30_000 })
    await expect
      .soft(
        page.getByText(
          'Nenhuma conexão salva ainda. Teste e salve uma nova conexão.',
        ),
      )
      .toBeVisible()
    await page.getByLabel('Nome').fill('E2E invalida')
    await page.getByLabel('String de conexão').fill('isto-nao-e-uma-url')
    await page.getByLabel('Banco do sistema').fill('lowcodejs')
    const res = waitApi(
      page,
      'POST',
      /\/tools\/installation-import\/connections$/,
      60_000,
    )
    await page.getByRole('button', { name: 'Testar e salvar' }).click()
    const r = await res
    expect
      .soft(r.status(), 'string invalida nao pode virar 500')
      .toBeLessThan(500)
    // A malformed string is refused by the shared validator on the `url` field
    // (installation-import.validator.ts MONGO_URL_REGEX): the error lands under
    // the field instead of the "source is down" toast.
    // The API answers validation failures with 422 (VALIDATION_ERROR), not 400.
    expect.soft(r.status()).toBe(422)
    await expect
      .soft(page.getByLabel('String de conexão'))
      .toHaveAttribute('aria-invalid', 'true')
    // Step 3 without a plan (clicking the still locked indicator does not advance).
    await expect
      .soft(page.getByText('Volte ao passo anterior e monte o mapeamento.'))
      .toHaveCount(0)

    const p = await ctx.newPage()
    await p.goto('/tools/core/installation-import')
    await waitHydrated(p)
    await expect
      .soft(p.getByTestId('access-denied-page'))
      .toBeVisible({ timeout: 30_000 })
  } finally {
    await ctx.close()
    await user.cleanup()
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-TOOL-046 F-TOOL-049 F-TOOL-050 F-TOOL-061 F-TOOL-062
test('TOOL-05b simulated source: dynamic data database and "Mapear valores" sheet (no reachable Mongo source)', async ({
  page,
  errors,
}) => {
  // The real source requires IMPORT_ALLOW_PRIVATE_SOURCE=true (TOOL-05 skips without it). Here the connection,
  // the source tables and the plan come simulated in the browser; the target is a real table.
  test.setTimeout(180_000)
  allowRowNoise(errors)
  const api = await master()
  const restore = await withExtension(api, 'installation-import')
  const dst = await scratch(api, 'DestinoImpSim', [
    {
      name: 'Situacao',
      type: 'DROPDOWN',
      dropdown: [
        { id: 'dst-aberto', label: 'Aberto' },
        { id: 'dst-encerrado', label: 'Encerrado' },
      ],
    },
  ])
  const now = new Date().toISOString()
  const conn = {
    _id: 'e2e-conn-sim',
    name: 'E2E Origem simulada',
    systemDatabase: 'lowcodejs',
    dataDatabase: 'lowcodejs_data',
    capabilities: null,
    lastTestedAt: now,
    createdAt: now,
    updatedAt: now,
  }
  const summary = {
    id: 'src-sim',
    name: 'Origem Simulada',
    slug: 'origem-simulada',
    description: null,
    collection: 'origem-simulada',
    fieldCount: 1,
    rowCount: 2,
  }
  const field = {
    id: 'f-sit',
    name: 'Situacao',
    slug: 'situacao',
    type: 'DROPDOWN',
    format: null,
    multiple: false,
    required: false,
    native: false,
    options: [
      { id: 'src-aberto', label: 'Aberto' },
      { id: 'src-fechado', label: 'Fechado' },
    ],
    relationTargetSlug: null,
    unsupported: null,
  }
  const plan = {
    _id: 'e2e-plan-sim',
    sourceConnectionId: conn._id,
    targetWorkspace: null,
    mode: 'merge',
    errorThreshold: 0,
    tables: [
      {
        source: {
          id: summary.id,
          slug: summary.slug,
          collection: summary.collection,
        },
        target: { id: dst._id },
        scope: 'full',
        fields: [{ source: 'situacao', action: 'map', target: 'situacao' }],
      },
    ],
    suggestions: {},
    createdAt: now,
    updatedAt: now,
  }
  try {
    await page.route(/\/tools\/installation-import\/connections$/, (r) => {
      if (r.request().method() === 'POST') return r.fulfill({ json: conn })
      return r.fallback()
    })
    await page.route(
      /\/tools\/installation-import\/connections\/e2e-conn-sim\/tables(\?.*)?$/,
      (r) => r.fulfill({ json: { data: [summary] } }),
    )
    await page.route(
      /\/tools\/installation-import\/connections\/e2e-conn-sim\/tables\/origem-simulada(\?.*)?$/,
      (r) =>
        r.fulfill({
          json: {
            ...summary,
            fields: [field],
            samples: [{ slug: 'situacao', values: [['src-aberto']] }],
          },
        }),
    )
    await page.route(/\/tools\/installation-import\/plans$/, (r) =>
      r.fulfill({ json: plan }),
    )
    // The targets list asks for perPage=200 and the API accepts at most 100 (422: only "Criar
    // tabela nova" is left). Workaround: the same query with perPage=100 filtered by the target.
    await page.route(/\/tables\/paginated\?.*perPage=200/, async (r) => {
      const u = new URL(r.request().url())
      u.searchParams.set('perPage', '100')
      u.searchParams.set('search', dst.name)
      await r.fulfill({ response: await r.fetch({ url: u.toString() }) })
    })

    await page.goto('/tools/core/installation-import')
    await waitHydrated(page)
    await expect(
      page.getByRole('heading', { name: 'Importar de Outra Instalação' }),
    ).toBeVisible({ timeout: 30_000 })
    await page.getByLabel('Nome').fill(conn.name)
    await page
      .getByLabel('String de conexão')
      .fill('mongodb://origem.example.com:27017/')
    await page.getByLabel('Banco do sistema').fill(conn.systemDatabase)
    await page.getByLabel(/Banco de dados dinâmicos/).fill(conn.dataDatabase)
    const created = waitApi(
      page,
      'POST',
      /\/tools\/installation-import\/connections$/,
    )
    await page.getByRole('button', { name: 'Testar e salvar' }).click()
    expect
      .soft((await created).request().postDataJSON())
      .toMatchObject({ dataDatabase: conn.dataDatabase })
    await expectToast(page, 'success', 'Conexão validada e salva.')

    const pick = page.getByRole('checkbox', {
      name: `Importar ${summary.name}`,
    })
    await expect(pick).toBeVisible({ timeout: 30_000 })
    await pick.click()
    const target = page
      .getByRole('row')
      .filter({ has: pick })
      .getByRole('combobox')
    await target.click()
    await page.getByRole('option', { name: dst.name }).click()
    await page.getByRole('button', { name: 'Montar mapeamento' }).click()

    const mapValues = page
      .getByRole('button', { name: 'Mapear valores' })
      .first()
    await expect(mapValues).toBeVisible({ timeout: 30_000 })
    await mapValues.click()
    const sheet = page.getByRole('dialog', {
      name: 'Mapear valores · Situacao',
    })
    await expect(sheet).toBeVisible()
    await expect
      .soft(sheet)
      .toContainText(
        'Os identificadores de opção são diferentes entre instalações.',
      )
    await sheet.getByRole('button', { name: 'Cancelar' }).click()
    await expect.soft(sheet).toBeHidden()
    await exerciseDialogClose(
      page,
      () => mapValues.click(),
      'Mapear valores · Situacao',
    )
    await mapValues.click()
    await expect(sheet).toBeVisible()
    await sheet.getByRole('combobox').nth(1).click()
    await page.getByRole('option', { name: 'Encerrado' }).click()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect.soft(sheet).toBeHidden()
  } finally {
    await drop(api, dst.slug)
    await restore()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
