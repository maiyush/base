import { statePath } from './support/actors'
import { master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import {
  countRequests,
  exerciseDialogClose,
  force500,
  pickComboOption,
  waitApi,
} from './support/base-ui'
import { alnum } from './support/env'
import { sizedFile } from './support/files'
import { defined, typed } from './support/narrow'
import {
  allowGlobalDups,
  allowRowNoise,
  blurSave,
  createRow,
  drop,
  dropRow,
  fieldGroup,
  getRow,
  openNewRow,
  scratch,
  textbox,
  trackDraftId,
} from './support/rows'
import { expect, test } from './support/test'

/**
 * ROW-01 (docs/USER-FLOWS.md 2.14) — create a record with every type on
 * `e2e-todos-campos` (early draft → auto-save on blur → Save), and the
 * negatives (a)..(g). Screens: `TC/row-detail.tsx`, `TC/row-auto-save-form.tsx`,
 * `TC/row-fields-create.tsx`, `TC/table-row/*`, `TC/table-cells/*`.
 * Each test deletes through the API the record it created.
 */
test.use({ storageState: statePath('master') })

const SLUG = 'e2e-todos-campos'
const AUTO_SAVE = /\/tables\/e2e-todos-campos\/rows\/auto-save$/

// covers: F-ROW-001 F-ROW-005 F-ROW-014 F-ROW-015 F-ROW-016 F-ROW-017 F-ROW-018 F-ROW-019 F-ROW-021
// covers: F-ROW-024 F-ROW-026 F-RFLD-001 F-RFLD-002 F-RFLD-004 F-RFLD-006 F-RFLD-007 F-RFLD-008 F-RFLD-009
// covers: F-RFLD-010 F-RFLD-011 F-RFLD-013 F-RFLD-016 F-RFLD-018 F-RFLD-019 F-GROW-011
// covers: F-CELL-001 F-CELL-002 F-CELL-003 F-CELL-004 F-CELL-005 F-CELL-006 F-CELL-007 F-CELL-010 F-CELL-011
// covers: F-CELL-014 F-CELL-015
test('ROW-01 create a record with every type (draft, auto-save on blur, save)', async ({
  page,
  errors,
  axe,
}) => {
  allowGlobalDups(errors)
  const api = await master()
  const text = alnum('RowUm')
  let rowId: string | undefined
  try {
    // No eager-create: opening saves nothing; the draft is born on the first auto-save
    // (a PATCH .../auto-save WITHOUT `_id`), the following ones carry the `_id`.
    let eager = 0
    let withId = 0
    page.on('request', (r) => {
      if (r.method() !== 'PATCH') return
      const u = new URL(r.url())
      if (!AUTO_SAVE.test(u.pathname)) return
      if (u.searchParams.get('_id')) withId += 1
      else eager += 1
    })
    await openNewRow(page, SLUG)
    await expect(
      page.getByRole('heading', { name: 'Novo registro' }),
    ).toBeVisible()
    await axe('row-create')
    expect
      .soft(eager + withId, 'abrir "Novo registro" nao grava (V-04)')
      .toBe(0)

    // Label with an asterisk on required fields (F-RFLD-001).
    await expect
      .soft(
        fieldGroup(page, 'Nome').locator('[data-slot="field-required-mark"]'),
      )
      .toHaveText('* (obrigatório)')
    // REACTION / EVALUATION / FIELD_GROUP are not form fields.
    const fieldsBox = page.getByTestId('create-row-fields')
    for (const hidden of ['Curtir', 'Nota'])
      await expect
        .soft(fieldsBox.getByText(hidden, { exact: true }))
        .toHaveCount(0)
    // HTML_CONTENT: read only, rendered content (F-RFLD-007).
    await expect.soft(fieldsBox.getByText('Aviso da tabela E2E')).toBeVisible()
    // FIELD_GROUP goes to the inline block (F-GROW-011).
    await expect
      .soft(page.getByTestId('group-rows-inline'))
      .toContainText(
        'Nenhum item adicionado. Use "Adicionar item" para incluir o primeiro.',
      )

    const draft = waitApi(page, 'PATCH', AUTO_SAVE)
    await textbox(page, 'Nome (obrigatório)').fill(text)
    await textbox(page, 'Texto (obrigatório)').fill(text)
    await blurSave(page)
    rowId = typed<{ _id: string }>(await (await draft).json())._id
    expect(rowId).toBeTruthy()
    expect.soft(eager, 'o rascunho nasce num unico PATCH sem _id').toBe(1)
    await expect
      .soft(
        page.getByText('Rascunho: campos obrigatórios faltando'),
        'com os obrigatorios preenchidos o indicador ainda diz "campos obrigatórios faltando" (use-auto-save.ts: status draft enquanto rascunho)',
      )
      .toHaveCount(0)
    const before = withId
    await textbox(page, 'Inteiro').fill('42')
    // blurSave waits for the PATCH response: a duplicate from the same blur is already out.
    await blurSave(page)
    expect
      .soft(
        withId - before,
        'um PATCH de auto-save por blur (mais = dup-request)',
      )
      .toBeLessThanOrEqual(1)
    await textbox(page, 'Email').fill('row01@e2e.local')
    await expect.soft(textbox(page, 'Email')).toHaveAttribute('type', 'email')
    await page
      .getByTestId('create-row-fields')
      .getByRole('textbox', { name: 'Cpf' })
      .fill('52998224725')
    await expect
      .soft(page.getByRole('textbox', { name: 'Cpf' }))
      .toHaveValue('529.982.247-25')
    // 6.106: the screen shows the mask, the API saves only the digits.
    const cpfSave = waitApi(page, 'PATCH', AUTO_SAVE)
    await blurSave(page)
    expect
      .soft(
        typed<{ cpf?: string }>(await (await cpfSave).json()).cpf,
        'CPF gravado sem mascara (6.106)',
      )
      .toBe('52998224725')
    await page
      .getByRole('textbox', { name: 'Longo' })
      .fill('Texto longo do ROW-01')
    const rich = page
      .getByTestId('table-row-rich-text')
      .locator('[contenteditable="true"]')
      .first()
    await rich.click()
    await page.keyboard.type('Conteudo ')
    await page.keyboard.press('Control+b')
    await page.keyboard.type('negrito')
    await page.keyboard.press('Control+b')
    await pickComboOption(page, 'Selecione situação', 'Aberto')
    await pickComboOption(page, 'Selecione tags', 'Urgente')
    await fieldGroup(page, 'Tags')
      .locator('[data-slot="combobox-chip-input"]')
      .click()
    await page.getByRole('option', { name: 'Interno' }).click()
    await page.keyboard.press('Escape')
    await expect
      .soft(fieldGroup(page, 'Tags').locator('[data-slot="combobox-chip"]'))
      .toHaveCount(2)
    const date = fieldGroup(page, 'Data').getByRole('textbox')
    await expect.soft(date).toHaveAttribute('placeholder', 'DD/MM/AAAA')
    await date.fill('15/03/2026')
    await page.keyboard.press('Tab')
    // The trigger is named by the field label (`id` + `htmlFor`).
    await page.getByRole('button', { name: 'Categoria', exact: true }).click()
    // TreeList: the treeitem holds the keyboard; ArrowRight opens the node.
    await page.getByRole('treeitem', { name: 'Produto' }).focus()
    await page.keyboard.press('ArrowRight')
    await page.getByRole('treeitem', { name: 'Software' }).click()
    await page.keyboard.press('Escape')
    await expect
      .soft(fieldGroup(page, 'Categoria').getByRole('button').first())
      .toContainText('Software')
    // The user selector reads /users/lookup since VIEW-FORUM-01a (cf1e147).
    const users = waitApi(page, 'GET', /\/users\/lookup$/)
    await pickComboOption(page, 'Selecione responsavel', /Master E2E/, 'Master')
    await users
    await pickComboOption(page, 'Selecione grupos', /Registrado|Registered/)
    await page.keyboard.press('Escape')
    const rel = waitApi(page, 'GET', /\/tables\/e2e-alvo\/rows\/paginated$/)
    await pickComboOption(page, 'Selecione alvo', 'Alvo 1')
    await rel.catch(() => null)
    await blurSave(page)

    // On the first visit the list only shows the columns that fit the width
    // (useFitColumns, 4ed6bc335) and "Alvo", "Categoria", "Responsavel" and "Itens" come
    // after "Data"/"Arquivo"/"Anexos". A stored column choice wins over the fit
    // (lib/local-store.ts storeKey), so the cells below are asserted with it set.
    await page.evaluate(
      (key) =>
        localStorage.setItem(
          key,
          JSON.stringify({ columnVisibility: { texto: true } }),
        ),
      `lowcodejs:table-state:v1:list-view:${SLUG}`,
    )

    // Save → PUT /rows/:id → back to the list (without F5).
    const put = waitApi(
      page,
      'PUT',
      new RegExp(`/tables/${SLUG}/rows/${rowId}$`),
    )
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    expect((await put).status()).toBe(200)
    await expect(page).toHaveURL(new RegExp(`/tables/${SLUG}(\\?|$)`))
    await page
      .getByRole('button', { name: 'Última página', exact: true })
      .click()
    const line = page
      .getByTestId('table-list-view')
      .locator('tbody tr', { hasText: text })
      .first()
    await expect(line, 'a linha nova aparece na lista sem F5').toBeVisible({
      timeout: 20_000,
    })
    // LIST cells (F-CELL-*).
    await expect.soft(line.getByTestId('text-short-cell').first()).toBeVisible()
    await expect
      .soft(line.locator('a[href="mailto:row01@e2e.local"]'))
      .toBeVisible()
    await expect
      .soft(line.getByTestId('date-cell').filter({ hasText: '15/03/2026' }))
      .toBeVisible()
    await expect
      .soft(line.getByTestId('dropdown-cell').filter({ hasText: 'Aberto' }))
      .toBeVisible()
    await expect
      .soft(line.getByTestId('category-cell').filter({ hasText: 'Software' }))
      .toBeVisible()
    await expect
      .soft(
        line.getByTestId('user-cell').filter({ hasText: 'Master E2E' }).first(),
      )
      .toBeVisible()
    await expect
      .soft(line.getByTestId('relationship-cell').filter({ hasText: 'Alvo 1' }))
      .toBeVisible()
    await expect.soft(line.getByTestId('field-group-cell')).toBeVisible()

    // Persisted (API) and the detail shows each value in the field format.
    const saved = await getRow(api, SLUG, rowId)
    expect.soft(saved.status).toBe('published')
    expect.soft(saved.inteiro).toBe('42')
    expect.soft(String(saved.rico)).toContain('negrito')
    await line.click()
    // Record URL is row/$rowId since 02376b440 (row?_id= only redirects).
    await expect(page).toHaveURL(new RegExp(`/row/${rowId}`))
    const detail = page.getByTestId('row-detail-view')
    await expect(detail).toBeVisible()
    await expect
      .soft(detail.getByTestId('date-cell').filter({ hasText: '15/03/2026' }))
      .toBeVisible()
    await expect
      .soft(detail.getByTestId('dropdown-cell').filter({ hasText: 'Aberto' }))
      .toBeVisible()
    await expect
      .soft(detail.getByTestId('user-cell').first())
      .toContainText('Master E2E')
    await expect
      .soft(
        detail.locator('strong', { hasText: 'negrito' }).first(),
        'HTML do rich text renderizado',
      )
      .toBeVisible()
    await expect.soft(detail.getByText('Aviso da tabela E2E')).toBeVisible()
    await axe('row-detail')
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await dropRow(api, SLUG, rowId)
  }
})

// covers: F-ROW-018 F-ROW-021 F-ROW-022 F-ROW-023
test('ROW-01a save with an empty required field: message on the field, draft indicator, no PUT', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  await openNewRow(page, SLUG)
  const puts = countRequests(page, 'PUT', /\/tables\/e2e-todos-campos\/rows\//)
  const patches = countRequests(page, 'PATCH', AUTO_SAVE)
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect
    .soft(fieldGroup(page, 'Nome').getByRole('alert'))
    .toHaveText('Nome é obrigatório')
  await expect
    .soft(fieldGroup(page, 'Texto').getByRole('alert'))
    .toHaveText('Texto é obrigatório')
  await expect
    .soft(page.getByText('Rascunho: campos obrigatórios faltando'))
    .toBeVisible()
  // The required check runs before any request in the same handler: the messages on screen
  // mean the submit was refused, with nothing sent.
  expect.soft(puts(), 'Salvar invalido nao chama PUT').toBe(0)
  expect.soft(patches(), 'Salvar invalido nao cria rascunho').toBe(0)
  await expect(page).toHaveURL(/\/row\/new$/)
  // Without a draft (nothing was saved), Cancel just goes back to the list, without the discard dialog.
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/tables/${SLUG}(\\?|$)`))
  await expect
    .soft(page.getByRole('alertdialog', { name: 'Descartar este rascunho?' }))
    .toHaveCount(0)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-RFLD-002 F-RFLD-003 F-RFLD-004
test('ROW-01b invalid e-mail, CPF and integer show the field message', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  errors.allow({ kind: 'http', status: 422 })
  const api = await master()
  const draftId = trackDraftId(page, SLUG)
  try {
    await openNewRow(page, SLUG)
    await textbox(page, 'Email').fill('nao-e-email')
    await page.keyboard.press('Tab')
    await expect
      .soft(fieldGroup(page, 'Email').getByRole('alert'))
      .toHaveText('E-mail inválido')
    await page.getByRole('textbox', { name: 'Cpf' }).fill('1234')
    await page.keyboard.press('Tab')
    await expect
      .soft(fieldGroup(page, 'Cpf').getByRole('alert'))
      .toHaveText('CPF inválido')
    // Integer blocks letters on the keyboard (only digits and `-`).
    await textbox(page, 'Inteiro').pressSequentially('12a3')
    await expect.soft(textbox(page, 'Inteiro')).toHaveValue('123')
    // Text with the ALPHA_NUMERIC format and without the IS_ALPHA_NUMERIC rule: the format only says how to
    // render (payload-validator.service.ts: ALPHA_NUMERIC => null), so a space is accepted.
    await textbox(page, 'Texto (obrigatório)').fill('com espaco')
    await blurSave(page)
    await expect
      .soft(
        fieldGroup(page, 'Texto').getByRole('alert'),
        'formato ALPHA_NUMERIC sem regra nao recusa espaco',
      )
      .toHaveCount(0)
    expect
      .soft(errors.unexpected().filter((e) => e.kind !== 'http'))
      .toEqual([])
  } finally {
    await dropRow(api, SLUG, draftId())
  }
})

// covers: F-ROW-021
test('ROW-01c unique value on the server only: 422 goes back to the field', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(api, 'Unico', [
    {
      name: 'Codigo',
      type: 'TEXT_SHORT',
      validations: [{ rule: 'IS_UNIQUE', config: {} }],
    },
  ])
  const dup = alnum('Dup')
  try {
    await createRow(api, t.slug, { nome: 'Existente', codigo: dup })
    errors.allow({ kind: 'http', status: 422 })
    await openNewRow(page, t.slug)
    await textbox(page, 'Nome (obrigatório)').fill(alnum('Novo'))
    await textbox(page, 'Codigo').fill(dup)
    const put = waitApi(page, 'PUT', new RegExp(`/tables/${t.slug}/rows/`))
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    expect.soft((await put).status()).toBe(422)
    await expect
      .soft(
        fieldGroup(page, 'Codigo').getByRole('alert'),
        '422 mapeado de volta ao campo',
      )
      .toBeVisible()
    await expect.soft(page).toHaveURL(/\/row\/new$/)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})

// covers: F-ROW-021
test('ROW-01d double click on Save sends a single PUT', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const textValue = alnum('Duplo')
  let rowId: string | undefined
  try {
    await openNewRow(page, SLUG)
    const draft = waitApi(page, 'PATCH', AUTO_SAVE)
    await textbox(page, 'Nome (obrigatório)').fill(textValue)
    await textbox(page, 'Texto (obrigatório)').fill(textValue)
    await blurSave(page)
    rowId = typed<{ _id: string }>(await (await draft).json())._id
    const puts = countRequests(page, 'PUT', new RegExp(`/rows/${rowId}$`))
    await page.getByRole('button', { name: 'Salvar', exact: true }).dblclick()
    // Both clicks are out before the navigation back to the list, which follows the PUT.
    await expect(page).toHaveURL(new RegExp(`/tables/${SLUG}(\\?|$)`))
    expect.soft(puts(), 'submit duplo = 1 PUT').toBe(1)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await dropRow(api, SLUG, rowId)
  }
})

// covers: F-ROW-017 F-ROW-012
test('ROW-01e editing two fields in a row and leaving right after saves both', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const textItem = alnum('Flush')
  // Draft through the API (auto-save only applies to drafts: a published record only saves on
  // Save and asks before discarding, see ROW-01e2).
  const { _id } = await ok<{ _id: string }>(
    await api.patch(`/tables/${SLUG}/rows/auto-save`, {
      data: { nome: textItem, texto: textItem },
    }),
  )
  try {
    await page.goto(`/tables/${SLUG}/row/${_id}/edit`)
    await waitHydrated(page)
    await expect(page.getByTestId('auto-save-row-form')).toBeVisible({
      timeout: 30_000,
    })
    await textbox(page, 'Inteiro').fill('777')
    await page.keyboard.press('Tab')
    await textbox(page, 'Email').fill('flush@e2e.local')
    // Leaves through the header arrow right after (without waiting for the debounce).
    await page.getByRole('button', { name: 'Voltar' }).first().click()
    await expect(page).not.toHaveURL(/\/edit$/)
    await expect
      .poll(async () => (await getRow(api, SLUG, _id)).inteiro, {
        timeout: 10_000,
      })
      .toBe('777')
    await expect
      .poll(async () => (await getRow(api, SLUG, _id)).email, {
        timeout: 10_000,
        message:
          'o segundo campo tambem precisa ser gravado ao sair (flush no unmount)',
      })
      .toBe('flush@e2e.local')
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await dropRow(api, SLUG, _id)
  }
})

test('ROW-01e2 published record: leaving with a change asks before discarding and nothing is saved', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const textEntry = alnum('Pub')
  const { _id } = await createRow(api, SLUG, {
    nome: textEntry,
    texto: textEntry,
  })
  try {
    const patches = countRequests(page, 'PATCH', AUTO_SAVE)
    await page.goto(`/tables/${SLUG}/row/${_id}/edit`)
    await waitHydrated(page)
    await expect(page.getByTestId('auto-save-row-form')).toBeVisible({
      timeout: 30_000,
    })
    await textbox(page, 'Inteiro').fill('777')
    await page.keyboard.press('Tab')
    await page.getByRole('button', { name: 'Voltar' }).first().click()
    const dlg = page.getByRole('alertdialog', {
      name: 'Descartar as alterações?',
    })
    await expect(dlg).toBeVisible()
    await dlg.getByRole('button', { name: 'Descartar alterações' }).click()
    await expect(page).not.toHaveURL(/\/edit$/)
    expect.soft(patches(), 'publicado nao tem auto-save').toBe(0)
    expect.soft((await getRow(api, SLUG, _id)).inteiro ?? null).toBeNull()
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await dropRow(api, SLUG, _id)
  }
})

// covers: F-ROW-018
test('ROW-01f in edit mode the initial indicator should not say "Novo registro"', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const textRef = alnum('Ind')
  const { _id } = await createRow(api, SLUG, { nome: textRef, texto: textRef })
  try {
    await page.goto(`/tables/${SLUG}/row/${_id}/edit`)
    await waitHydrated(page)
    await expect(page.getByTestId('auto-save-row-form')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(
        page.getByText('Novo registro', { exact: true }),
        'registro existente em edicao rotulado como "Novo registro" (auto-save-status.tsx:38-40)',
      )
      .toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await dropRow(api, SLUG, _id)
  }
})

// covers: F-ROW-017 F-RFLD-014
test('ROW-01g upload in progress: the indicator must not say "Salvo" without having saved', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const texto = alnum('Upl')
  const { _id } = await createRow(api, SLUG, { nome: texto, texto })
  try {
    // Holds the upload parts so the upload stays "in progress".
    await page.route(
      (u) => /\/storage\/uploads\/.+\/parts\//.test(u.pathname),
      async (route) => {
        await new Promise((r) => setTimeout(r, 6_000))
        await route.continue()
      },
    )
    await page.goto(`/tables/${SLUG}/row/${_id}/edit`)
    await waitHydrated(page)
    await expect(page.getByTestId('auto-save-row-form')).toBeVisible({
      timeout: 30_000,
    })
    const patches = countRequests(page, 'PATCH', /\/rows\/auto-save$/)
    await fieldGroup(page, 'Anexos')
      .locator('input[type="file"]')
      .setInputFiles(sizedFile('meio.bin', 9 * 1024 * 1024))
    await expect(
      page.getByRole('button', { name: 'Salvar', exact: true }),
      'Salvar desabilitado durante o upload',
    ).toBeDisabled({ timeout: 10_000 })
    await textbox(page, 'Inteiro').fill('5')
    await page.keyboard.press('Tab')
    // Published row: no auto-save at all (only drafts auto-save), so no debounce to wait for.
    expect.soft(patches(), 'registro publicado nao tem auto-save').toBe(0)
    await expect
      .soft(
        page.getByText(/^Salvo /),
        'indicador diz "Salvo" sem PATCH (row-auto-save-form.tsx:338 + use-auto-save.ts:74-79)',
      )
      .toHaveCount(0)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await dropRow(api, SLUG, _id)
  }
})

test('ROW-01 5xx on save: toast with "Tentar de novo" and the form keeps the typed input', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const texto = alnum('Cinco')
  let rowId: string | undefined
  try {
    await openNewRow(page, SLUG)
    const draft = waitApi(page, 'PATCH', AUTO_SAVE)
    await textbox(page, 'Nome (obrigatório)').fill(texto)
    await textbox(page, 'Texto (obrigatório)').fill(texto)
    await blurSave(page)
    rowId = typed<{ _id: string }>(await (await draft).json())._id
    errors.allow({ kind: 'http', status: 500 })
    errors.allow({ kind: 'toast-error' })
    await force500(page, new RegExp(`/tables/${SLUG}/rows/${rowId}$`), 'PUT')
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    const t = page.locator('[data-sonner-toast][data-type="error"]', {
      hasText: 'Erro ao salvar o registro',
    })
    await expect(t).toBeVisible({ timeout: 15_000 })
    await expect
      .soft(
        t.getByRole('button', { name: 'Tentar de novo' }),
        'toast de 5xx sem acao "Tentar de novo"',
      )
      .toBeVisible()
    await expect.soft(page).toHaveURL(/\/row\/new$/)
    await expect.soft(textbox(page, 'Texto (obrigatório)')).toHaveValue(texto)
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await dropRow(api, SLUG, rowId)
  }
})

// covers: F-RFLD-001 F-RFLD-003 F-RFLD-004 F-RFLD-005 F-RFLD-011 F-RFLD-012 F-RFLD-017 F-RFLD-020 F-RFLD-023 F-RFLD-024
// covers: F-ROW-015 F-CELL-001
test('ROW-01h form routes/_private/tables/$slug/-components/table-row/related-row-create-dialog.tsx and extra fields: password, hint, phone, URL, chips with limit, new option, multiple user, relationship with limit and create related, ?category=', async ({
  page,
  errors,
}) => {
  errors.allow({ kind: 'http', status: 422, url: /\/rows\/auto-save/ })
  allowRowNoise(errors)
  const api = await master()
  const alvo = await scratch(api, 'RelAlvo', [
    { name: 'Codigo', type: 'TEXT_SHORT' },
  ])
  const targetName = defined(alvo.fields.find((f) => f.slug === 'nome'))
  await createRow(api, alvo.slug, { nome: 'Primeiro', codigo: 'P1' })
  await createRow(api, alvo.slug, { nome: 'Segundo', codigo: 'P2' })
  const t = await scratch(api, 'Extras', [
    { name: 'Senha', type: 'TEXT_SHORT', format: 'PASSWORD' },
    { name: 'Telefone', type: 'TEXT_SHORT', format: 'PHONE', tip: 'Com DDD' },
    { name: 'Site', type: 'TEXT_SHORT', format: 'URL' },
    { name: 'Padrao', type: 'TEXT_SHORT', defaultValue: 'ValorPadrao' },
    {
      name: 'Rotulos',
      type: 'DROPDOWN',
      multiple: true,
      visibleChipsLimit: 1,
      allowCustomDropdownOptions: true,
      dropdown: [
        { id: 'a', label: 'Alfa' },
        { id: 'b', label: 'Beta' },
        { id: 'c', label: 'Gama' },
      ],
    },
    { name: 'Pessoas', type: 'USER', multiple: true },
    {
      name: 'Vinculos',
      type: 'RELATIONSHIP',
      multiple: true,
      allowCreateRelationshipRecords: true,
      relationship: {
        table: { _id: alvo._id, slug: alvo.slug },
        field: { _id: targetName._id, slug: 'nome' },
        order: 'asc',
        formMode: 'select',
        max: 2,
        mirror: { multiple: false, visible: false },
      },
    },
    {
      name: 'Area',
      type: 'CATEGORY',
      category: [
        { id: 'norte', label: 'Norte', children: [] },
        { id: 'sul', label: 'Sul', children: [] },
      ],
    },
  ])
  try {
    // `?category=` pre-fills the 1st CATEGORY field (F-ROW-015).
    await page.goto(`/tables/${t.slug}/row/new?category=sul`)
    await waitHydrated(page)
    await expect(page.getByTestId('create-row-fields')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(fieldGroup(page, 'Area').getByRole('button').first())
      .toContainText('Sul')
    // Text field default value.
    await expect.soft(textbox(page, 'Padrao')).toHaveValue('ValorPadrao')
    // Password: type=password and toggle visibility.
    const password = page
      .getByTestId('create-row-fields')
      .locator('input[type="password"]')
    await password.fill('Segredo1')
    await page.getByRole('button', { name: 'Mostrar senha' }).click()
    await expect
      .soft(fieldGroup(page, 'Senha').locator('input').first())
      .toHaveAttribute('type', 'text')
    // Field hint.
    await page.getByRole('button', { name: 'Dica de Telefone' }).hover()
    await expect.soft(page.getByText('Com DDD')).toBeVisible()
    await page.getByRole('textbox', { name: 'Telefone' }).fill('11987654321')
    await expect
      .soft(page.getByRole('textbox', { name: 'Telefone' }))
      .toHaveValue('(11) 98765-4321')
    // Inputmask (use-mask-input) reformats on key events: `fill` swaps the whole value in one
    // step and the mask puts the previous number back. Typing over the selection is what a
    // person does.
    await page.getByRole('textbox', { name: 'Telefone' }).selectText()
    await page.keyboard.type('119')
    await page.keyboard.press('Tab')
    await expect
      .soft(fieldGroup(page, 'Telefone').getByRole('alert'))
      .toHaveText('Telefone inválido')
    await textbox(page, 'Site').fill('site-sem-esquema')
    await page.keyboard.press('Tab')
    await expect
      .soft(fieldGroup(page, 'Site').getByRole('alert'))
      .toHaveText('URL inválida. Use http:// ou https://')
    await textbox(page, 'Site').fill('https://exemplo.com')
    // Multiple dropdown with a chip limit (+N) and a new option.
    const chipInput = fieldGroup(page, 'Rotulos').locator(
      '[data-slot="combobox-chip-input"]',
    )
    await chipInput.click()
    await page.getByRole('option', { name: 'Alfa' }).click()
    await chipInput.click()
    await page.getByRole('option', { name: 'Beta' }).click()
    await page.keyboard.press('Escape')
    await expect.soft(fieldGroup(page, 'Rotulos').getByText('+1')).toBeVisible()
    const optPost = waitApi(page, 'POST', /\/fields\/[^/]+\/dropdown-option$/)
    await chipInput.click()
    await chipInput.fill('Delta')
    await page.getByRole('button', { name: 'Criar "Delta"' }).click()
    expect.soft((await optPost).ok()).toBe(true)
    await page.keyboard.press('Escape')
    // Multiple user: chips with the name.
    await pickComboOption(page, 'Selecione pessoas', /Master E2E/, 'Master')
    await page.keyboard.press('Escape')
    await expect
      .soft(
        fieldGroup(page, 'Pessoas')
          .locator('[aria-label="Master E2E"]')
          .first(),
      )
      .toBeVisible()
    // Multiple relationship (select) with limit 2 and create related.
    await pickComboOption(page, 'Adicionar vinculos', 'Primeiro')
    await expect
      .soft(fieldGroup(page, 'Vinculos').getByText('1/2 vínculos'))
      .toBeVisible()
    const relInput = fieldGroup(page, 'Vinculos').locator(
      '[data-slot="combobox-chip-input"]',
    )
    const openRelated = async (): Promise<void> => {
      await relInput.click()
      await page.getByRole('button', { name: 'Novo registro' }).click()
    }
    // 0.12: Cancel, Esc and outside click close the sheet (without closing the form behind).
    await exerciseDialogClose(
      page,
      openRelated,
      `Novo registro em ${alvo.name}`,
    )
    await openRelated()
    const sheet = page.getByRole('dialog', {
      name: `Novo registro em ${alvo.name}`,
    })
    await expect(sheet).toBeVisible()
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    await expect.soft(sheet.getByText('Nome é obrigatório')).toBeVisible()
    await expect
      .soft(
        sheet.getByRole('textbox', { name: 'Nome (obrigatório)' }),
        'rotulo do sheet aponta para o id "nome" do form de tras (id duplicado)',
      )
      .toBeVisible({ timeout: 2_000 })
    await sheet.getByPlaceholder('Digite nome').fill('Terceiro')
    const created = waitApi(
      page,
      'POST',
      new RegExp(`/tables/${alvo.slug}/rows$`),
    )
    await sheet.getByRole('button', { name: 'Salvar' }).click()
    expect.soft((await created).status()).toBe(201)
    await expect
      .soft(page.locator('[data-sonner-toast]', { hasText: 'Registro criado' }))
      .toBeVisible()
    await expect
      .soft(fieldGroup(page, 'Vinculos').getByText('2/2 vínculos'))
      .toBeVisible()
    await expect
      .soft(fieldGroup(page, 'Vinculos').getByRole('combobox').first())
      .toHaveAttribute('placeholder', 'Limite de 2 vínculos atingido')
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
    await drop(api, alvo.slug)
  }
})

// covers: F-ROW-020
test('ROW-01i "table.row.create" extension slot at the top of the form (doc-transcription)', async ({
  page,
  errors,
}) => {
  allowRowNoise(errors)
  const api = await master()
  const t = await scratch(api, 'Slot', [])
  try {
    await openNewRow(page, t.slug)
    // The slot's only consumer is the doc-transcription TOOL. A tool has no table scope, and
    // ExtensionSlot (isPluginAllowedForTable) only filters PLUGINs by it, so the button shows.
    const btn = page.getByRole('button', { name: 'Transcrever documento' })
    await expect(
      btn,
      'slot table.row.create renders the doc-transcription tool',
    ).toBeVisible({ timeout: 20_000 })
    await btn.click()
    const dlg = page.getByRole('dialog', { name: 'Transcrever documento' })
    await expect.soft(dlg).toBeVisible()
    await page.keyboard.press('Escape')
    await expect.soft(dlg).toBeHidden()
    // Filling fields from the document (onFillFields) depends on the OpenAI key.
    expect.soft(errors.unexpected()).toEqual([])
  } finally {
    await drop(api, t.slug)
  }
})
