import { statePath } from './support/actors'
import { createRow, getTable, listRows, master } from './support/api'
import { waitHydrated } from './support/auth'
import { allowShellDups, expectToast, toast, waitApi } from './support/base-ui'
import { uniq } from './support/env'
import { allowSessionSwitchNoise } from './support/session'
import {
  dropTable,
  importBtn,
  loadYaml,
  openSchema,
  slugOf,
  yamlFile,
} from './support/tables'
import { expect, test } from './support/test'

// Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
// findings measured in tests/cross; here they are noise for the test measuring its own flow.
test.beforeEach(({ errors }) => {
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * TBL-04 (docs/USER-FLOWS.md 2.12) — `/tables/schema-import` (`R/-components/schema-import.tsx`,
 * `schema-reference.tsx`; screen without data-testid). The YAML is generated here in the format the screen
 * documents (EXAMPLE_YAML in schema-import.tsx:33-92): DROPDOWN options as {label, color} and
 * relationship {table: <slug>, field: <field slug>} — the common `files.yaml()` uses options as a
 * plain list, which is not the example format.
 */
test.use({ storageState: statePath('master') })

// covers: F-SCH-001 F-SCH-002 F-SCH-004 F-SCH-005 F-SCH-006 F-SCH-008 F-SCH-009 F-SCH-011 F-SCH-012
test('TBL-04 "Ver exemplo" fills the editor; its own schema creates 2 related tables', async ({
  page,
  errors,
  a11y,
}) => {
  // Monaco worker coming from the CDN (cross-origin) is aborted by the browser: environment, not the screen.
  const api = await master()
  const tag = uniq('')
  const customers = `E2E Schema Clientes ${tag}`.slice(0, 40)
  const orders = `E2E Schema Pedidos ${tag}`.slice(0, 40)
  const cSlug = slugOf(customers)
  const pSlug = slugOf(orders)
  try {
    await openSchema(page)
    await expect.soft(page).toHaveTitle(/Importar Schema/)
    await expect
      .soft(
        page.getByText(
          'Cole ou carregue um arquivo YAML para criar várias tabelas de uma vez.',
        ),
      )
      .toBeVisible()
    await a11y('schema-import')
    await expect(importBtn(page), 'editor vazio deixa importar').toBeDisabled()

    const monaco = page.locator('.monaco-editor').first()
    // Monaco ships in the app bundle (lib/monaco-local.ts): no CDN to skip on.
    await expect(monaco).toBeVisible({ timeout: 40_000 })

    await page.getByRole('button', { name: 'Ver exemplo' }).click()
    await expect
      .soft(page.locator('.monaco-editor .view-lines').first())
      .toContainText('Clientes')
    await expect(importBtn(page)).toBeEnabled()
    await page.getByRole('button', { name: 'Limpar' }).click()
    await expect.soft(importBtn(page)).toBeDisabled()

    // Script schema with unique names, loaded through "Carregar .yaml" (replaces the content).
    const body = [
      'tables:',
      `  - name: ${customers}`,
      '    style: LIST',
      '    visibility: RESTRICTED',
      '    fields:',
      '      - { name: Nome, type: TEXT_SHORT, required: true }',
      "      - { name: Situacao, type: DROPDOWN, options: [{ label: Ativo, color: '#16a34a' }, { label: Inativo, color: '#dc2626' }] }",
      `  - name: ${orders}`,
      '    fields:',
      '      - { name: Numero, type: TEXT_SHORT }',
      `      - { name: Cliente, type: RELATIONSHIP, relationship: { table: ${cSlug}, field: nome } }`,
      '',
    ].join('\n')
    await loadYaml(page, yamlFile(`schema-${tag}`, body))
    await expect
      .soft(page.locator('.monaco-editor .view-lines').first())
      .toContainText('E2E Schema Clientes')

    const res = waitApi(page, 'POST', /\/tables\/schema-import$/, 60_000)
    await importBtn(page).click()
    const r = await res
    expect(r.status()).toBeLessThan(300)
    expect.soft(r.request().postDataJSON()).toEqual({ yaml: body })
    await expectToast(page, 'success', 'Schema importado')
    await expect
      .soft(
        page
          .locator('[data-sonner-toast]', { hasText: '2 tabelas criadas' })
          .first(),
      )
      .toBeVisible()
    await expect(page.getByText('Criadas (2)')).toBeVisible()
    await expect
      .soft(page.getByText(`slug: ${cSlug}`, { exact: false }))
      .toBeVisible()

    // The relationship works: order linked to a customer.
    const pt = await getTable(api, pSlug)
    const rel = pt.fields.find((f) => f.type === 'RELATIONSHIP')
    expect.soft(rel?.relationship?.table?.slug).toBe(cSlug)
    const cli = await createRow(api, cSlug, { nome: 'Cliente E2E' })
    const ped = await createRow(api, pSlug, {
      nome: 'Pedido 1',
      numero: '1',
      [rel?.slug ?? 'cliente']: [cli._id],
    })
    const rows = await listRows(api, pSlug)
    const got = rows.data.find((x) => x._id === ped._id)
    expect
      .soft(JSON.stringify(got?.[rel?.slug ?? 'cliente'] ?? null))
      .toContain(cli._id)

    // "Abrir tabela" on the card leads to the created table.
    await page.getByRole('link', { name: 'Abrir tabela' }).first().click()
    await expect.soft(page).toHaveURL(new RegExp(`/tables/(${cSlug}|${pSlug})`))
  } finally {
    await dropTable(api, pSlug)
    await dropTable(api, cSlug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-SCH-010
test('TBL-04a invalid YAML shows "Schema inválido" with path and message', async ({
  page,
  errors,
}) => {
  // Monaco worker coming from the CDN (cross-origin) is aborted by the browser: environment, not the screen.
  errors.allow({ kind: 'http', status: 400, url: /schema-import/ })
  errors.allow({ kind: 'http', status: 422, url: /schema-import/ })
  await openSchema(page)
  await expect(page.locator('.monaco-editor').first()).toBeVisible({
    timeout: 40_000,
  })
  await page.locator('.monaco-editor').first().click()
  await page.keyboard.insertText('tables: [')
  const res = waitApi(page, 'POST', /\/tables\/schema-import$/)
  await importBtn(page).click()
  const status = (await res).status()
  expect.soft(status).toBeGreaterThanOrEqual(400)
  const box = page.getByText('Schema inválido. Corrija os campos abaixo')
  const errToast = toast(page, 'error', 'Erro ao importar schema').first()
  await expect.soft(box.or(errToast), 'YAML invalido sem retorno').toBeVisible()
  await expect
    .soft(box, 'erro de YAML sem a caixa de caminho/mensagem')
    .toBeVisible()
  // The error toast, when it shows together with the box, is the expected feedback for the invalid YAML.
  errors.allow({ kind: 'toast-error', text: /Erro ao importar schema/ })
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-04b errors only (no table created): the user needs feedback beyond the cards', async ({
  page,
  errors,
}) => {
  // Monaco worker coming from the CDN (cross-origin) is aborted by the browser: environment, not the screen.
  const api = await master()
  const name = uniq('E2E SchemaErr ').slice(0, 40)
  try {
    await openSchema(page)
    await loadYaml(
      page,
      yamlFile(
        `schema-err-${Date.now()}`,
        [
          'tables:',
          `  - name: ${name}`,
          '    fields:',
          '      - { name: Ruim, type: TIPO_QUE_NAO_EXISTE }',
          '',
        ].join('\n'),
      ),
    )
    const res = waitApi(page, 'POST', /\/tables\/schema-import$/)
    await importBtn(page).click()
    const r = await res
    // The unknown type stops at the body validator (`vine.enum(IMPORTABLE_FIELD_TYPES)`,
    // backend tables.validator.ts): the rejection is 4xx, and the screen shows the errors box.
    expect(
      r.status(),
      'tipo de campo desconhecido aceito',
    ).toBeGreaterThanOrEqual(400)
    errors.allow({ kind: 'http', status: r.status(), url: /schema-import/ })
    await expect
      .soft(page.getByText('Schema inválido. Corrija os campos abaixo'))
      .toBeVisible()
  } finally {
    await dropTable(api, slugOf(name))
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-SCH-003 F-SCH-007 F-SCH-013 F-SCH-014 F-SCH-015 F-SCH-016 F-SCH-017 F-SCH-018
test('TBL-04c Referência panel: sections, open/close below xl and "Voltar"', async ({
  page,
  errors,
}) => {
  // Monaco worker coming from the CDN (cross-origin) is aborted by the browser: environment, not the screen.
  await page.setViewportSize({ width: 1100, height: 900 })
  await openSchema(page)
  await expect(page.getByRole('heading', { name: 'Referência' })).toBeVisible()
  await expect
    .soft(
      page.getByText(
        'Tipos e propriedades aceitos no YAML. Clique para expandir.',
      ),
    )
    .toBeVisible()
  // Only "Tipos de campo (type)" open by default.
  await expect
    .soft(page.getByText('Use um destes valores em "type:" de cada campo.'))
    .toBeVisible()
  for (const [section, hint] of [
    ['Formatos (format)', 'Opcional. Combina com type'],
    ['Style de tabela (style)', 'Visualização padrão da tabela. Opcional.'],
    [
      'Visibilidade (visibility)',
      'Quem consegue ver a tabela. Default: PRIVATE.',
    ],
    ['Propriedades de campo', 'Todas opcionais. Aplicam-se a qualquer type.'],
  ] as const) {
    await page.getByRole('button', { name: section }).click()
    await expect.soft(page.getByText(hint).first(), section).toBeVisible()
  }
  for (const v of [
    'RELATIONSHIP',
    'DD_MM_YYYY',
    'GANTT',
    'RESTRICTED',
    'showInFilter',
  ])
    await expect.soft(page.getByText(v, { exact: false }).first()).toBeVisible()

  // Below xl: "Ocultar referência"/"Ver referência" toggles the panel; the "referência" link reopens it.
  await page.getByRole('button', { name: 'Ocultar referência' }).click()
  await expect
    .soft(page.getByRole('heading', { name: 'Referência' }))
    .toBeHidden()
  await expect
    .soft(page.getByRole('button', { name: 'Ver referência' }))
    .toBeVisible()
  await page.getByRole('button', { name: 'referência', exact: true }).click()
  await expect
    .soft(page.getByRole('heading', { name: 'Referência' }))
    .toBeVisible()

  await page.getByRole('link', { name: 'Voltar' }).click()
  await expect.soft(page).toHaveURL(/\/tables\/new$/)
  expect.soft(errors.unexpected()).toEqual([])
})

test('TBL-04d registered without CREATE_TABLE does not open /tables/schema-import', async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    storageState: statePath('registered'),
  })
  const page = await ctx.newPage()
  try {
    await page.goto('/tables/schema-import')
    await waitHydrated(page)
    // Anchor: the guard sends the visitor away; the screen never mounts.
    await expect.soft(page).not.toHaveURL(/schema-import/)
    await expect
      .soft(page.getByRole('heading', { name: 'Importar Schema' }))
      .toHaveCount(0)
  } finally {
    await ctx.close()
  }
})
