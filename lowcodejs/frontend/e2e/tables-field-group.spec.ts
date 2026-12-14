import type { Locator } from '@playwright/test'

import { statePath } from './support/actors'
import { createRow, getTable, master, ok } from './support/api'
import { waitHydrated } from './support/auth'
import {
  allowShellDups,
  choose,
  exerciseAlertDialog,
  expectToast,
  solveCaptcha,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { defined } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import {
  GROUP,
  childField,
  dropTable,
  groupMenu,
  groupSheet,
  openConfigMenu,
  openTable,
  saveGroupOrder,
  scratchTable,
} from './support/tables'
import { expect, test } from './support/test'

test.beforeEach(async ({ page, errors }) => {
  // Complementary recorder (confirmation AlertDialog and Base UI Select), see support/coverage-gaps.ts.
  await trackCoverageGaps(page)
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * FLD-05 (docs/USER-FLOWS.md 2.13) — field group (FIELD_GROUP): create the group, child fields,
 * "Gerenciar campos - <group>" sheet (`group-rows/group-field-management-sheet.tsx`,
 * `tables/$slug/-use-group-field-management.ts`) and items on the record (form
 * `routes/_private/tables/$slug/-components/group-rows/group-rows-inline.tsx`). Disposable table.
 */
test.use({ storageState: statePath('master') })

// covers: F-TCFG-008 F-TCFG-009 F-TCFG-010 F-TCFG-011 F-TCFG-012 F-TCFG-013 F-FLD-006 F-FLD-021 F-FLD-107
// covers: F-FMG-011 F-FMG-013 F-FMG-022 F-FMG-023 F-FMG-024 F-FMG-025 F-FMG-026 F-FMG-027 F-FMG-028
test('FLD-05 form routes/_private/tables/$slug/-components/group-rows/group-rows-inline.tsx: group, children, group sheet and items on the record', async ({
  page,
  errors,
  a11y,
}) => {
  test.setTimeout(240_000)
  const api = await master()
  const t = await scratchTable(api, 'E2E Grupo')
  try {
    // New group from the menu -> field/new?field-type=FIELD_GROUP.
    await openTable(page, t.slug)
    await openConfigMenu(page)
    await expect
      .soft(
        page.getByTestId('table-config-dropdown').getByText('Grupo de campos'),
      )
      .toBeVisible()
    await page
      .getByRole('menuitem', { name: 'Novo grupo', exact: true })
      .click()
    await expect(page).toHaveURL(/field-type=FIELD_GROUP/)
    await expect.soft(page.getByText('Novo grupo de campos')).toBeVisible()
    await expect
      .soft(
        page.getByTestId('table-field-type-select'),
        'tipo visivel com field-type=FIELD_GROUP',
      )
      .toHaveCount(0)
    await page.getByLabel(/^Título exibido/).fill(GROUP)
    const post = waitApi(page, 'POST', new RegExp(`/tables/${t.slug}/fields$`))
    await page.getByTestId('create-field-submit-btn').click()
    expect((await post).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Campo criado')

    await childField(page, t.slug, 'Descricao Item', true)
    await childField(page, t.slug, 'Quantidade Item', false)

    // A checked field shows in the general list.
    await openTable(page, t.slug)
    await expect
      .soft(
        page.getByRole('columnheader', { name: /Descricao Item/ }).first(),
        'filho com "Exibir na listagem geral" nao aparece na lista',
      )
      .toBeVisible()

    // Group sheet.
    await groupMenu(page, 'Gerenciar')
    await expect(groupSheet(page)).toBeVisible()
    await a11y('group-field-sheet')
    const it = (label: string): Locator =>
      groupSheet(page)
        .locator('div')
        .filter({ has: page.getByRole('button', { name: 'Arrastar campo' }) })
        .filter({ hasText: label })
        .last()
    const eye = waitApi(page, 'PUT', /\/groups\/itens-e2e\/fields\/[^/]+$/)
    await it('Quantidade Item').getByTitle('Ocultar campo').click()
    expect((await eye).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Campo atualizado com sucesso')
    const w = waitApi(page, 'PUT', /\/groups\/itens-e2e\/fields\/[^/]+$/)
    await it('Descricao Item').getByRole('textbox').fill('150')
    await w
    await expectToast(page, 'success', 'Largura atualizada para 150px')
    // Reorder by keyboard and save (PUT /tables/:slug with groups).
    const handle = it('Quantidade Item').getByRole('button', {
      name: 'Arrastar campo',
    })
    // The handles are in the open sheet (above): they have a box.
    const h = defined(await handle.boundingBox(), 'alca de "Quantidade Item"')
    const tg = defined(
      await it('Descricao')
        .getByRole('button', { name: 'Arrastar campo' })
        .boundingBox(),
      'alca de "Descricao"',
    )
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2)
    await page.mouse.down()
    await page.mouse.move(h.x + h.width / 2, h.y - 10, { steps: 5 })
    await page.mouse.move(tg.x + tg.width / 2, tg.y + 2, { steps: 15 })
    await page.mouse.up()
    await saveGroupOrder(page, t.slug)
    // Edit child -> /field/:id?group=itens-e2e.
    await it('Descricao Item')
      .getByRole('link', { name: 'Editar campo' })
      .click()
    await expect(page).toHaveURL(/\?group=itens-e2e/)
    await page.getByTestId('field-edit-btn').click()
    await expect
      .soft(
        page.getByText(
          'Slug técnico do campo de grupo. Alteração bloqueada para proteger dados existentes.',
        ),
      )
      .toBeVisible()
    await page.getByLabel(/^Título exibido/).fill('Descricao do Item')
    const upd = waitApi(page, 'PUT', /\/groups\/itens-e2e\/fields\/[^/]+$/)
    await page.getByTestId('field-update-submit-btn').click()
    expect((await upd).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Campo atualizado')

    // "Editar <child>" item of the group submenu.
    await openTable(page, t.slug)
    await groupMenu(page, /Editar Quantidade Item/)
    await expect(page).toHaveURL(/\?group=itens-e2e/)

    // Child trash: send (switch), restore and delete through the group sheet.
    await page.getByTestId('field-edit-btn').click()
    await page.getByRole('switch', { name: 'Enviar para lixeira' }).click()
    await expect
      .soft(
        page.getByRole('switch', { name: 'Exibir na listagem geral da lista' }),
      )
      .toBeDisabled()
    const tr = waitApi(page, 'PUT', /\/groups\/itens-e2e\/fields\/[^/]+$/)
    await page.getByTestId('field-update-submit-btn').click()
    expect((await tr).status()).toBeLessThan(300)
    await expectToast(page, 'warning', 'Campo enviado para lixeira')
    await openTable(page, t.slug)
    await groupMenu(page, 'Gerenciar')
    await groupSheet(page).getByRole('tab', { name: 'Lixeira (1)' }).click()
    const trashed = groupSheet(page)
      .locator('div')
      .filter({ has: page.getByTitle('Restaurar campo') })
      .filter({ hasText: 'Quantidade Item' })
      .last()
    const dlg = await exerciseAlertDialog(
      page,
      () => trashed.getByTitle('Restaurar campo').click(),
      'Restaurar o campo Quantidade Item?',
      { leaveOpen: true },
    )
    const rs = waitApi(
      page,
      'PATCH',
      /\/groups\/itens-e2e\/fields\/[^/]+\/unarchive$/,
    )
    await dlg.getByRole('button', { name: 'Restaurar' }).click()
    expect((await rs).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Campo restaurado')
    // Permanently delete the child (here there IS a toast).
    const tb = await getTable(api, t.slug)
    // The child was created by this test (childField above).
    const qtd = defined(
      tb.groups
        ?.find((g) => g.slug === 'itens-e2e')
        ?.fields.find((f) => f.slug === 'quantidade-item'),
      'campo quantidade-item do grupo',
    )
    await ok(
      await api.post(
        `/tables/${t.slug}/groups/itens-e2e/fields/${qtd._id}/archive`,
      ),
    )
    await page.keyboard.press('Escape')
    await openTable(page, t.slug)
    await groupMenu(page, 'Gerenciar')
    await groupSheet(page)
      .getByRole('tab', { name: /^Lixeira/ })
      .click()
    await trashed.getByTitle('Excluir permanentemente').click()
    const del = page.getByRole('alertdialog', {
      name: 'Excluir o campo Quantidade Item permanentemente?',
    })
    await solveCaptcha(del)
    const d = waitApi(page, 'DELETE', /\/fields\/[^/]+$/)
    await del.getByTestId('permanent-delete-confirm').click()
    expect((await d).status()).toBeLessThan(300)
    await expectToast(page, 'success', 'Campo excluído permanentemente')
    await page.keyboard.press('Escape')

    // Group items on the record: add and remove.
    const row = await createRow(api, t.slug, { nome: 'Registro com itens' })
    // Detail by _id and /row/<id>: /tables/:slug/:rowSlug is the friendly slug link (the table has none).
    await page.goto(`/tables/${t.slug}/row/${row._id}`)
    await waitHydrated(page)
    const edit = page.getByRole('link', { name: 'Editar', exact: true })
    // `isVisible` does not wait (the timeout is ignored): the detail opens in read mode and "Editar"
    // arrives after hydration. The inline group only exists in edit mode.
    await expect(edit).toBeVisible({ timeout: 30_000 })
    await edit.click()
    const inline = page.getByTestId('group-rows-inline').first()
    await expect(inline).toBeVisible({ timeout: 30_000 })
    await inline.getByRole('button', { name: 'Adicionar item' }).click()
    // The item route is /tables/:slug/rows/:rowId/groups/:groupSlug (useGroupRowCreateMutation); the card saves
    // by itself with a 300 ms debounce from the fill, which is why the wait comes before it.
    const save = page.waitForResponse(
      (r) =>
        /\/rows\/[^/]+\/groups\/itens-e2e(\?|$)/.test(r.url()) &&
        r.request().method() === 'POST',
      { timeout: 30_000 },
    )
    await inline
      .getByLabel(/Descricao do Item/)
      .first()
      .fill('ItemUm')
    await page.keyboard.press('Tab')
    expect.soft((await save).status()).toBeLessThan(300)
    // "Editar" leads to the edit page's own URL (/edit): F5 reopens already in edit mode, without the button.
    await page.reload()
    await waitHydrated(page)
    await expect(page).toHaveURL(/\/edit$/)
    await expect
      .soft(
        page
          .getByTestId('group-rows-inline')
          .first()
          .getByRole('textbox')
          .first(),
      )
      .toHaveValue('ItemUm', { timeout: 30_000 })
    const rm = (): Promise<void> =>
      page.getByRole('button', { name: 'Remover o item 1' }).click()
    const rdlg = await exerciseAlertDialog(page, rm, 'Remover o item 1?', {
      leaveOpen: true,
    })
    await expect
      .soft(rdlg)
      .toContainText('O item sai do registro e não vai para a lixeira.')
    const rdel = page.waitForResponse(
      (r) =>
        /\/rows\/[^/]+\/groups\/itens-e2e\/[^/?]+/.test(r.url()) &&
        r.request().method() === 'DELETE',
    )
    await rdlg.getByRole('button', { name: 'Remover' }).click()
    expect.soft((await rdel).status()).toBeLessThan(300)
    await expect
      .soft(
        page
          .getByText(
            'Nenhum item adicionado. Use "Adicionar item" para incluir o primeiro.',
          )
          .first(),
      )
      .toBeVisible()
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('FLD-05a group help text cites the "Gerenciar <group>" menu that exists', async ({
  page,
  errors,
}) => {
  // FE-121: the text cited a "Gerenciar grupo de campos" menu that does not exist; now it cites
  // Configuração > "Grupo de campos" section > "Gerenciar" followed by the group name.
  const api = await master()
  const t = await scratchTable(api, 'E2E GrupoAjuda', [
    { name: 'Blocos', type: 'FIELD_GROUP' },
  ])
  try {
    // The help text only shows when the type is picked in the form: the
    // `field-type=FIELD_GROUP` preset hides the type select and the text.
    await page.goto(`/tables/${t.slug}/field/new`)
    await waitHydrated(page)
    await choose(
      page,
      page.getByTestId('table-field-type-select').getByRole('combobox'),
      'Grupo de campos',
    )
    await expect(
      page.getByText(
        'O grupo de campos é composto por outros campos, configurados no menu "Configuração" da tabela, seção "Grupo de campos", em "Gerenciar" seguido do nome do grupo.',
      ),
    ).toBeVisible({ timeout: 30_000 })
    await openTable(page, t.slug)
    await openConfigMenu(page)
    await expect
      .soft(
        page
          .getByTestId('table-config-dropdown')
          .getByText('Grupo de campos', { exact: true }),
      )
      .toBeVisible()
    await expect
      .soft(
        page.getByRole('menuitem', { name: /^Gerenciar\s*Blocos$/ }),
        'o texto cita um menu que nao existe',
      )
      .toBeVisible()
    await page.keyboard.press('Escape')
  } finally {
    await dropTable(api, t.slug)
  }
  expect.soft(errors.unexpected()).toEqual([])
})
