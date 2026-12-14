import type { Locator } from '@playwright/test'

import { statePath } from './support/actors'
import { createField, getTable, master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import {
  clickIfVisible,
  countRequests,
  exerciseDialogClose,
  expectToast,
  pickComboOption,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { withExtension } from './support/extensions'
import { asText, defined, typed } from './support/narrow'
import {
  PUB3,
  allowRowNoise,
  createRow,
  drop,
  fieldGroup,
  getRow,
  listRow,
  openNewRow,
  scratch,
} from './support/rows'
import { openTable } from './support/tables'
import { expect, test } from './support/test'

type RelationshipField = {
  name: string
  type: string
  permissions: typeof PUB3
  relationship: {
    table: { _id: string; slug: string }
    field: { _id: string; slug: string }
    order: string
    mirror: { multiple: boolean; visible: boolean }
  }
}

/**
 * PLG-01..04 (docs/USER-FLOWS.md 2.17) — plugins mounted in the table slots: register IP
 * (`extensions/apps/plugins/register-ip`), conditional fields
 * (`extensions/forms/plugins/conditional-fields`), cascade dropdown
 * (`extensions/forms/plugins/cascade-dropdown`) and print (`extensions/core/plugins/print-table`).
 * Enabled plugin and scope restricted to disposable tables; everything is restored in the `finally`.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(({ page }) => trackCoverageGaps(page))

// covers: F-PLG-003 F-EXT-035
test('PLG-01 "Registrar IP": double click registers once and writes the IP to the "ip" field', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  errors.allow({ kind: 'toast-error', text: /Não foi possível registrar o IP/ })
  errors.allow({ kind: 'http', url: /\/plugins\/register-ip\// })
  const api = await master()
  const t = await scratch(api, 'RegIp', [{ name: 'Ip', type: 'TEXT_SHORT' }])
  const noIp = await scratch(api, 'SemIp')
  const restore = await withExtension(api, 'register-ip', [t._id, noIp._id])
  try {
    const { _id } = await createRow(api, t.slug, { nome: 'ComIpG' })
    await openTable(page, t.slug)
    await listRow(page, 'ComIpG').getByRole('button', { name: 'Ações' }).click()
    const item = page.getByTestId('plugin-register-ip')
    await expect(item).toBeVisible()
    await expect.soft(item).toContainText('Registrar IP')
    const posts = countRequests(
      page,
      'POST',
      new RegExp(`/plugins/register-ip/${t.slug}/${_id}$`),
    )
    await item.dblclick()
    await expectToast(page, 'success', 'IP registrado')
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: /IP .+ gravado no registro\./,
        }),
      )
      .toBeVisible()
    // The success toast comes after the response: a second POST would already be on the wire.
    expect.soft(posts(), 'duplo clique = um POST').toBe(1)
    expect
      .soft(asText((await getRow(api, t.slug, _id)).ip ?? ''), 'IP gravado')
      .toMatch(/\d+\.\d+|:/)
    await page.keyboard.press('Escape')

    // Table without an "ip" field: error toast with the hint.
    await createRow(api, noIp.slug, { nome: 'SemCampoIp' })
    await openTable(page, noIp.slug)
    await listRow(page, 'SemCampoIp')
      .getByRole('button', { name: 'Ações' })
      .click()
    await page.getByTestId('plugin-register-ip').click()
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'Não foi possível registrar o IP',
        }),
      )
      .toBeVisible()
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'Confirme que a tabela tem o campo "ip"',
        }),
      )
      .toBeVisible()
  } finally {
    await restore()
    await drop(api, t.slug)
    await drop(api, noIp.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-PLG-002
test('PLG-01a record "Copiar link" (same table.row.actions slot): link with the _id', async ({
  page,
  context,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(api, 'CopiarLink')
  const restore = await withExtension(api, 'copy-record-link', [t._id])
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const { _id } = await createRow(api, t.slug, { nome: 'LinkG' })
    await openTable(page, t.slug)
    await listRow(page, 'LinkG').getByRole('button', { name: 'Ações' }).click()
    const item = page.getByTestId('plugin-copy-record-link')
    await expect(item).toContainText('Copiar link')
    await item.click()
    await expect
      .soft(
        page.getByTestId('plugin-copy-record-link'),
        'closeOnClick=false: o menu fica aberto',
      )
      .toBeVisible()
    await expectToast(page, 'success', 'Link copiado')
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'O link do registro está na área de transferência.',
        }),
      )
      .toBeVisible()
    expect
      .soft(await page.evaluate(() => navigator.clipboard.readText()))
      .toContain(`/tables/${t.slug}/row/${_id}`)
  } finally {
    await restore()
    await drop(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-PLG-004 F-PLG-005 F-PLG-006 F-PLG-007 F-PLG-008 F-PLG-009 F-PLG-010 F-PLG-011 F-PLG-012
// covers: F-PLG-013 F-PLG-014 F-PLG-015 F-PLG-016 F-EXT-004
test('PLG-02 conditional fields: "Fechado" rule hides "Longo" on the form; conflict; saving sends the hidden one', async ({
  page,
  errors,
  a11y,
}) => {
  test.setTimeout(180_000)
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(api, 'Condicional', [
    {
      name: 'Situacao',
      type: 'DROPDOWN',
      dropdown: [
        { id: 'aberto', label: 'Aberto' },
        { id: 'fechado', label: 'Fechado' },
      ],
    },
    { name: 'Longo', type: 'TEXT_LONG', format: 'PLAIN_TEXT' },
    { name: 'Extra', type: 'TEXT_SHORT' },
  ])
  const noDrop = await scratch(api, 'SemDropdown')
  const restore = await withExtension(api, 'conditional-fields', [
    t._id,
    noDrop._id,
  ])
  try {
    // Table without dropdown/category: warning and "Adicionar regra" disabled.
    await openTable(page, noDrop.slug)
    await page
      .getByRole('button', { name: 'Configuração', exact: true })
      .click()
    await page.getByTestId('plugin-conditional-fields-config').click()
    const sheet = page.getByRole('dialog', { name: 'Campos condicionais' })
    await expect(sheet).toBeVisible()
    await expect
      .soft(
        sheet.getByText(
          'Crie um campo do tipo dropdown ou categoria para usar como controlador das regras.',
        ),
      )
      .toBeVisible()
    await expect
      .soft(sheet.getByRole('button', { name: 'Adicionar regra' }))
      .toBeDisabled()
    await page.keyboard.press('Escape')

    await openTable(page, t.slug)
    const open = async (): Promise<void> => {
      const item = page.getByTestId('plugin-conditional-fields-config')
      // The menu re-renders right after the sheet closes ("detached" item): reopen until it sticks.
      await expect(async () => {
        if (!(await item.isVisible()))
          await page
            .getByRole('button', { name: 'Configuração', exact: true })
            .click()
        await expect(item).toBeVisible({ timeout: 3_000 })
        await expect.soft(item).toContainText('Configurar condicionais')
        await item.click({ timeout: 3_000 })
        await expect(sheet).toBeVisible({ timeout: 3_000 })
      }).toPass({ timeout: 30_000 })
      // The Configuração menu must be gone before the sheet is used: while its popup
      // stays mounted it intercepts clicks on the sheet (PLG-02 failure, 042.log).
      await expect(item).toBeHidden()
    }
    await open()
    await expect
      .soft(
        sheet.getByText(
          'Configure regras desta tabela para mostrar ou ocultar campos nos formulários.',
        ),
      )
      .toBeVisible()
    await expect
      .soft(
        sheet.getByText(
          'Nenhuma regra configurada para esta tabela. Use "Adicionar regra" para criar a primeira.',
        ),
      )
      .toBeVisible({ timeout: 15_000 })
    await a11y('conditional-fields-sheet')
    await sheet.getByRole('button', { name: 'Cancelar' }).click()
    await exerciseDialogClose(page, open, 'Campos condicionais')
    await open()

    // Rule 1: Situacao = Fechado -> hide Longo.
    await sheet.getByRole('button', { name: 'Adicionar regra' }).click()
    await page.getByTestId('conditional-rule-toggle-0').click()
    await expect
      .soft(page.getByTestId('conditional-rule-toggle-0'))
      .toContainText('1. Regra 1')
    await page.getByTestId('conditional-rule-label-0').fill('Esconder longo')
    const selects = sheet.getByRole('combobox')
    await expect.soft(selects.nth(0)).toContainText('Situacao')
    await selects.nth(1).click()
    await page.getByRole('option', { name: 'Fechado' }).click()
    // Each box is named "<Mostrar|Ocultar> <field>"; the visible label repeats on every row.
    const targetBoxes = (
      field: string,
      which: 'Mostrar' | 'Ocultar',
    ): Locator =>
      sheet.getByRole('checkbox', {
        name: `${which} ${field}`,
        exact: true,
      })
    const hideLongo = targetBoxes('Longo', 'Ocultar').first()
    await hideLongo.click()
    await expect.soft(hideLongo).toBeChecked()
    await expect
      .soft(page.getByTestId('conditional-rule-toggle-0'))
      .toContainText(/Situacao = Fechado - 1 campo afetado/)

    // Rule 2 on the same field (Fechado -> show Longo): between different rules the order
    // decides (conditional-form-rules.test.ts: "allows overlaps between different rules because
    // order defines priority"); a conflict only exists within the same rule, and the screen does not even allow
    // checking Show and Hide together (F-PLG-013). No alert and Salvar stays free.
    await sheet.getByRole('button', { name: 'Adicionar regra' }).click()
    await page.getByTestId('conditional-rule-toggle-1').click()
    const rule2Selects = sheet.getByRole('combobox')
    await rule2Selects.nth(3).click()
    await page.getByRole('option', { name: 'Fechado' }).last().click()
    await targetBoxes('Longo', 'Mostrar').last().click()
    await expect
      .soft(sheet.getByText('Existem conflitos nas regras'))
      .toHaveCount(0)
    await expect
      .soft(sheet.getByRole('button', { name: 'Salvar' }))
      .toBeEnabled()
    // Move and remove.
    await expect
      .soft(page.getByTestId('conditional-rule-move-up-0'))
      .toBeDisabled()
    await expect
      .soft(page.getByTestId('conditional-rule-move-down-1'))
      .toBeDisabled()
    await page.getByTestId('conditional-rule-move-up-1').click()
    await page.getByTestId('conditional-rule-move-down-0').click()
    await page.getByTestId('conditional-rule-remove-1').click()
    await expect
      .soft(sheet.getByText('Existem conflitos nas regras'))
      .toBeHidden()

    const res = waitApi(
      page,
      'PUT',
      new RegExp(`/plugins/conditional-fields/tables/${t.slug}/config$`),
    )
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    const r = await res
    expect(r.status()).toBeLessThan(300)
    const rules = typed<{
      rules: Array<{
        label: string
        sourceValue: string
        hideFieldIds: Array<string>
      }>
    }>(r.request().postDataJSON()).rules
    expect.soft(rules).toHaveLength(1)
    expect
      .soft(rules[0])
      .toMatchObject({ label: 'Esconder longo', sourceValue: 'fechado' })
    await expectToast(page, 'success', 'Configuração salva')
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'As regras de campos condicionais foram atualizadas.',
        }),
      )
      .toBeVisible()
    await expect.soft(sheet, 'salvar nao fecha').toBeVisible()
    await page.keyboard.press('Escape')

    // Form: Fechado hides Longo right away; Aberto shows it.
    await openNewRow(page, t.slug)
    const longo = fieldGroup(page, 'Longo')
    await expect(longo).toBeVisible()
    await longo.getByRole('textbox').fill('Texto que ficara oculto')
    await pickComboOption(page, 'Selecione situacao', 'Fechado')
    await expect
      .soft(fieldGroup(page, 'Longo'), 'Fechado oculta Longo')
      .toBeHidden()
    // Once a value is picked, the placeholder (combobox accessible name) becomes its label
    // (table-row-dropdown-field.tsx), as PLG-03 already assumes.
    await pickComboOption(page, 'Fechado', 'Aberto')
    await expect
      .soft(fieldGroup(page, 'Longo'), 'Aberto mostra Longo')
      .toBeVisible()
    await pickComboOption(page, 'Aberto', 'Fechado')
    await page
      .getByTestId('create-row-fields')
      .getByRole('textbox', { name: 'Nome (obrigatório)', exact: true })
      .fill('CondUm')
    const put = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${t.slug}/rows/[^/]+$`),
      30_000,
    ).catch(() => null)
    const post = waitApi(
      page,
      'POST',
      new RegExp(`/tables/${t.slug}/rows$`),
      30_000,
    ).catch(() => null)
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    const saved = (await put) ?? (await post)
    // Without PUT or POST (both timed out) there is no body, and nothing was sent.
    const body = typed<Record<string, unknown> | undefined>(
      saved?.request().postDataJSON(),
    )
    expect
      .soft(
        body?.longo ?? null,
        'Salvar do registro nao manda o valor do campo escondido (row-auto-save-form.tsx, omitHiddenConditionalValues)',
      )
      .toBeNull()
  } finally {
    // Saving goes back to the table list: without leaving the app, its GET raced with the drop (404).
    await page.goto('about:blank').catch(() => null)
    await restore()
    await drop(api, t.slug)
    await drop(api, noDrop.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-PLG-017 F-PLG-018 F-PLG-019 F-PLG-020 F-PLG-021 F-PLG-022 F-PLG-023 F-PLG-024 F-PLG-025
// covers: F-PLG-026 F-PLG-027 F-EXT-004
test('PLG-03 Estado -> Cidade cascade dropdown: configure, filter and effect on the form', async ({
  page,
  errors,
  a11y,
}) => {
  test.setTimeout(240_000)
  allowRowNoise(errors)
  const api = await master()
  const estados = await scratch(api, 'Estados')
  const nameE = defined(estados.fields.find((f) => f.slug === 'nome'))
  const rel = (
    label: string,
    target: { _id: string; slug: string },
    fieldId: string,
  ): RelationshipField => ({
    name: label,
    type: 'RELATIONSHIP',
    permissions: PUB3,
    // N:1: several cities per state. A non-multiple mirror is 1:1 (FE-016).
    relationship: {
      table: { _id: target._id, slug: target.slug },
      field: { _id: fieldId, slug: 'nome' },
      order: 'asc',
      mirror: { multiple: true, visible: false },
    },
  })
  const cidades = await scratch(api, 'Cidades')
  await createField(api, cidades.slug, rel('Estado', estados, nameE._id))
  await createField(api, cidades.slug, rel('Estado Antigo', estados, nameE._id))
  const cidadesDoc = await getTable(api, cidades.slug)
  const nameC = defined(cidadesDoc.fields.find((f) => f.slug === 'nome'))
  const end = await scratch(api, 'Enderecos')
  await createField(api, end.slug, rel('Estado', estados, nameE._id))
  const cidadeField = await createField(
    api,
    end.slug,
    rel('Cidade', cidades, nameC._id),
  )
  const sp = await createRow(api, estados.slug, { nome: 'SaoPaulo' })
  const rj = await createRow(api, estados.slug, { nome: 'RioDeJaneiro' })
  await createRow(api, cidades.slug, { nome: 'Campinas', estado: [sp._id] })
  // One city per state: on Postgres two records cannot point to the same target (FE-145).
  await createRow(api, cidades.slug, { nome: 'Niteroi', estado: [rj._id] })
  const restore = await withExtension(api, 'cascade-dropdown', [end._id])
  try {
    await page.goto(`/tables/${end.slug}/field/${cidadeField._id}`)
    await waitHydrated(page)
    await expect(page.getByTestId('field-detail-page')).toBeVisible({
      timeout: 30_000,
    })
    // On the detail screen the edit form may need edit mode.
    await clickIfVisible(page.getByRole('link', { name: /^Editar$/ }).first())
    const panel = page.getByText('Dropdown em cascata').first()
    await expect(panel).toBeVisible({ timeout: 30_000 })
    await expect
      .soft(
        page
          .getByText(/Configuração ainda não salva|Configuração salva/)
          .first(),
      )
      .toBeVisible()
    await a11y('cascade-dropdown-panel')

    const dlg = page.getByRole('dialog', {
      name: 'Configurar atualização de Cidade',
    })
    const openCfg = async (): Promise<void> => {
      await page
        .getByRole('button', { name: 'Configurar', exact: true })
        .click()
      await expect(dlg).toBeVisible()
    }
    await openCfg()
    await expect
      .soft(dlg)
      .toContainText(
        'Escolha qual campo, ao sofrer alteração, deve atualizar as opções deste campo.',
      )
    await dlg.getByRole('button', { name: 'Cancelar' }).click()
    await exerciseDialogClose(page, openCfg, 'Configurar atualização de Cidade')
    await openCfg()

    // Parent and matching field (Cidades has 2 relationships to Estados).
    const parent = dlg.getByRole('combobox').first()
    await parent.click()
    await page.getByRole('option', { name: 'Estado', exact: true }).click()
    await expect
      .soft(dlg.getByText(`Campo correspondente em ${cidades.name}`))
      .toBeVisible()
    const child = dlg.getByRole('combobox').nth(1)
    await child.click()
    await page.getByRole('option', { name: 'Estado', exact: true }).click()

    // Filter: field -> operator -> value; remove and add again.
    await expect
      .soft(
        dlg.getByText(
          'Sem filtros extras, apenas o campo escolhido limita as opções.',
        ),
      )
      .toBeVisible()
    await dlg.getByRole('button', { name: 'Adicionar filtro' }).click()
    const filterRow = dlg
      .getByRole('button', { name: 'Remover filtro' })
      .locator('..')
    const fField = filterRow.getByRole('combobox').first()
    await fField.click()
    await page.getByRole('option', { name: 'Nome' }).click()
    const fOp = filterRow.getByRole('combobox').nth(1)
    await fOp.click()
    for (const o of ['Contém', 'Igual', 'Diferente', 'Vazio', 'Não vazio'])
      await expect
        .soft(page.getByRole('option', { name: o, exact: true }))
        .toBeVisible()
    await page.getByRole('option', { name: 'Não vazio' }).click()
    await dlg.getByRole('button', { name: 'Remover filtro' }).click()
    await dlg.getByRole('button', { name: 'Adicionar filtro' }).click()
    await dlg
      .getByRole('button', { name: 'Remover filtro' })
      .locator('..')
      .getByRole('combobox')
      .first()
      .click()
    await page.getByRole('option', { name: 'Nome' }).click()
    await dlg
      .getByRole('button', { name: 'Remover filtro' })
      .locator('..')
      .getByRole('combobox')
      .nth(1)
      .click()
    await page.getByRole('option', { name: 'Contém' }).click()
    await dlg
      .getByRole('button', { name: 'Remover filtro' })
      .locator('..')
      .getByPlaceholder('Valor')
      .fill('a')

    const res = waitApi(
      page,
      'PUT',
      new RegExp(
        `/plugins/cascade-dropdown/tables/${end.slug}/fields/${cidadeField._id}/config$`,
      ),
    )
    await dlg.getByRole('button', { name: 'Salvar configuração' }).click()
    const r = await res
    expect(r.status(), await r.text()).toBeLessThan(300)
    const body = typed<Record<string, unknown>>(r.request().postDataJSON())
    expect.soft(body).toMatchObject({
      sourceTableSlug: cidades.slug,
      parentFieldSlug: 'estado',
      childFieldSlug: 'estado',
      parentWidth: 30,
      childWidth: 70,
    })
    await expectToast(page, 'success', 'Configuração salva')
    await expect
      .soft(
        page.locator('[data-sonner-toast]', {
          hasText: 'O dropdown em cascata foi configurado com sucesso',
        }),
      )
      .toBeVisible()
    await expect.soft(dlg).toBeHidden()
    await expect
      .soft(page.getByText(/Cidade será atualizado quando .+ mudar\./))
      .toBeVisible()

    // The "Ativo" switch with a saved config writes right away. The config is born off
    // (enabled: false in the plugin default): turns on, off and on again, one PUT per click.
    const active = page
      .getByText('Ativo', { exact: true })
      .locator('..')
      .getByRole('switch')
    const toggles = countRequests(page, 'PUT', /\/plugins\/cascade-dropdown\//)
    await expect.soft(active).not.toBeChecked()
    for (const want of [true, false, true]) {
      const put = waitApi(
        page,
        'PUT',
        /\/plugins\/cascade-dropdown\/.*\/config$/,
      )
      await active.click()
      expect
        .soft(
          typed<{ enabled: boolean }>((await put).request().postDataJSON())
            .enabled,
        )
        .toBe(want)
      await expect(active).toBeEnabled()
    }
    await expect.soft(active).toBeChecked()
    expect
      .soft(toggles(), 'Ativo com config salva faz PUT na hora')
      .toBeGreaterThanOrEqual(1)
    const cfg = await ok<{ enabled: boolean }>(
      await api.get(
        `/plugins/cascade-dropdown/tables/${end.slug}/fields/${cidadeField._id}/config`,
      ),
    )
    expect.soft(cfg.enabled).toBe(true)

    // Effect on the form: picking the state narrows the cities; switching clears.
    await openNewRow(page, end.slug)
    const cascade = page.getByTestId('table-row-relationship-cascade')
    await expect(cascade).toBeVisible({ timeout: 20_000 })
    const cityInput = cascade.getByRole('combobox')
    await expect
      .soft(cityInput, 'sem estado a cidade fica travada')
      .toBeDisabled()
    await pickComboOption(page, 'Selecione estado', 'SaoPaulo')
    await expect(cityInput).toBeEnabled({ timeout: 15_000 })
    await cityInput.click()
    await expect
      .soft(page.getByRole('option', { name: 'Campinas' }))
      .toBeVisible({ timeout: 15_000 })
    await expect
      .soft(
        page.getByRole('option', { name: 'Niteroi' }),
        'cidade de outro estado nao aparece',
      )
      .toHaveCount(0)
    await page.getByRole('option', { name: 'Campinas' }).click()
    // Once the state is picked, the combobox placeholder (and accessible name) becomes the chosen label.
    await pickComboOption(page, 'SaoPaulo', 'RioDeJaneiro')
    await expect
      .soft(cascade, 'trocar o estado limpa a cidade')
      .not.toContainText('Campinas')
  } finally {
    // Leaves the form before deleting the tables: the draft auto-save (debounce) went out after the
    // DELETE and came back 404 TABLE_NOT_FOUND (Mongo run).
    await page.goto('about:blank').catch(() => null)
    await restore()
    for (const s of [end.slug, cidades.slug, estados.slug]) await drop(api, s)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-PLG-001 F-EXT-004
test('PLG-04 "Imprimir tabela" calls window.print() with the table name', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(api, 'Imprimir')
  const restore = await withExtension(api, 'print-table', [t._id])
  try {
    await page.addInitScript(() => {
      window.__printed = 0
      window.print = (): void => {
        window.__printed += 1
      }
    })
    await openTable(page, t.slug)
    const btn = page.getByTestId('plugin-print-table')
    await expect(btn).toBeVisible({ timeout: 20_000 })
    await expect.soft(btn).toContainText(`Imprimir ${t.name}`)
    await btn.hover()
    await expect
      .soft(
        page
          .getByRole('tooltip')
          .or(page.locator('[data-slot="tooltip-content"]'))
          .first(),
      )
      .toContainText(`Imprimir ${t.name}`)
    await btn.click()
    expect.soft(await page.evaluate(() => window.__printed)).toBe(1)
  } finally {
    await restore()
    await drop(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})
