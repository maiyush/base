import type { Locator } from '@playwright/test'

import { statePath } from './support/actors'
import {
  allMenus,
  api,
  createTempMenu,
  createTempUser,
  destroyUser,
} from './support/admin'
import type { MenuDoc } from './support/admin'
import { PNG_1PX, idOf, ok } from './support/api'
import { uiLogin } from './support/auth'
import {
  allowShellDups,
  clickOutside,
  comboPick,
  countRequests,
  expandSidebar,
  expectToast,
  force500,
  rowAction,
  rowWith,
  sidebarItem,
  toast,
  waitApi,
  waitOk,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { resetRateLimit, uniq } from './support/env'
import { withExtension } from './support/extensions'
import {
  PREFIX,
  cleanupMenus,
  dragIfStillAfter,
  gotoMenusSearch,
  inner,
  pickMenuTable,
  pickType,
  reopenReorder,
  restoreInitialPage,
} from './support/menus'
import { defined, typed } from './support/narrow'
import { actorContext } from './support/session'
import { expect, test } from './support/test'

/**
 * Script section 2.6 (MENU-01..MENU-06) and map 3.9-3.14 (F-MENU-*, F-PAGE-*).
 * Disposable menus "E2E MB ..."; home page and sidebar order restored in the finally.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(async ({ errors, page }) => {
  // A hard reload (account/workspace switch, F5) drops the socket mid-handshake: browser noise.
  errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
  await trackCoverageGaps(page)
  allowShellDups(errors)
})

test.describe('Menus and pages (MENU-*)', () => {
  // covers: F-MENU-001 F-MENU-005 F-MENU-007 F-MENU-015 F-MENU-023 F-MENU-040 F-MENU-041 F-MENU-042 F-MENU-043 F-MENU-044 F-MENU-045 F-MENU-046 F-MENU-047 F-MENU-048 F-MENU-049 F-MENU-050 F-MENU-051 F-MENU-052 F-MENU-053 F-MENU-054 F-MENU-055 F-PAGE-001 F-PAGE-003 F-PAGE-004
  test('MENU-01 create a menu of each type (create-menu-form) and navigate through the sidebar', async ({
    page,
    errors,
    a11y,
  }) => {
    test.setTimeout(300_000)
    errors.allow({ kind: 'http', status: 500, url: /\/menu$/ })
    errors.allow({ kind: 'toast-error', text: /Erro ao criar o menu/ })
    const master = await api('master')
    const tag = uniq('')
    const nm = (t: string): string => `${PREFIX} ${tag} ${t}`
    // One module enabled on purpose: the "Módulo de Extensão" type has an option to pick.
    const restoreDashboard = await withExtension(master, 'dashboard')
    try {
      await page.goto('/tables')
      await sidebarItem(page, 'Menus').first().click()
      await expect(page).toHaveURL(/\/menus/)
      await expect(page.getByTestId('menus-page')).toBeVisible()
      await expect
        .soft(page.getByRole('heading', { name: 'Gestão de Menus' }))
        .toBeVisible()
      await expect
        .soft(page.getByText('Gerencie os itens de menu e navegação'))
        .toBeVisible()
      await expect.soft(page).toHaveTitle(/Menus/)
      await a11y('menus-list')

      const openCreate = async (): Promise<Locator> => {
        await page.goto('/menus')
        await page.getByTestId('create-menu-btn').click()
        await expect(page).toHaveURL(/\/menus\/new$/)
        const form = page.getByTestId('create-menu-form')
        await expect(form).toBeVisible()
        return form
      }
      const submit = async (name: string): Promise<MenuDoc> => {
        const res = waitApi(page, 'POST', /^\/menu$/)
        await page.getByRole('button', { name: 'Criar' }).click()
        const r = await res
        expect(r.status(), `criar ${name}`).toBe(201)
        await expectToast(page, 'success', 'Menu criado')
        await expect(page).toHaveURL(/\/menus(\?|$)/)
        return typed<MenuDoc>(await r.json())
      }

      // (a) empty: default Tabela, "Informe o nome", no request.
      let form = await openCreate()
      await expect.soft(page.getByText('Criar novo menu')).toBeVisible()
      await a11y('menus-create')
      // The default type is Tabela, so the separator note only shows once Separador is picked.
      await expect.soft(form.getByTestId('separator-info')).toHaveCount(0)
      const posts = countRequests(page, 'POST', /^\/menu$/)
      await page.getByRole('button', { name: 'Criar' }).click()
      await expect.soft(form.getByText('Informe o nome')).toBeVisible()
      expect.soft(posts()).toBe(0)

      // Separator (root) — it will be the parent of the next ones. The type is picked: the
      // default is Tabela.
      await pickType(page, form, 'Separador')
      await expect.soft(form.getByTestId('separator-info')).toBeVisible()
      await expect
        .soft(
          form.getByText(
            'Este tipo só agrupa outros itens do menu e não abre nenhuma página.',
            { exact: false },
          ),
        )
        .toBeVisible()
      await expect
        .soft(
          form.getByText('Página inicial'),
          'separador nao tem "Página inicial"',
        )
        .toHaveCount(0)
      await form.locator('#name').fill(nm('Separador'))
      const sep = await submit(nm('Separador'))
      await expect
        .soft(
          sidebarItem(page, nm('Separador')),
          'separador nao apareceu na sidebar sem F5',
        )
        .toBeVisible()

      // Page: icon, parent, position, visibility, rich content; 5xx; double click.
      form = await openCreate()
      await form.locator('#name').fill(nm('Pagina'))
      await form.getByTestId('file-upload-input').setInputFiles({
        name: 'icone.png',
        mimeType: 'image/png',
        buffer: PNG_1PX,
      })
      await expect
        .soft(form.getByAltText('Pré-visualização do ícone'))
        .toBeVisible({ timeout: 20_000 })
      await pickType(page, form, 'Página')
      await expect.soft(form.getByTestId('separator-info')).toHaveCount(0)
      await comboPick(
        page,
        inner(form, 'field-menu-combobox'),
        nm('Separador').slice(-20),
        new RegExp(nm('Separador')),
      )
      await inner(form, 'field-menu-position-select').click()
      await page.getByRole('option', { name: 'Primeiro item' }).click()
      const vis = form
        .getByTestId('field-permission-binding')
        .getByRole('combobox')
      await vis.click()
      for (const o of ['Todos (Público)', 'Ninguém'])
        await expect
          .soft(
            page.getByRole('option', {
              name: new RegExp(`^${o.replace(/[()]/g, '\\$&')}`),
            }),
          )
          .toBeVisible()
      await page.getByRole('option', { name: /^Todos \(Público\)/ }).click()
      await page.getByRole('button', { name: 'Criar' }).click()
      await expect.soft(form.getByText('Informe o conteúdo HTML')).toBeVisible()
      const editor = form
        .getByTestId('field-editor')
        .locator('[contenteditable="true"]')
        .first()
      await editor.click()
      await page.keyboard.type('Conteudo da pagina E2E')
      // No fixed wait for the editor debounce: leaving the editor (the next click) emits the
      // value at once (`onBlur` in rich-editor/editor.tsx).
      await force500(page, /^\/menu$/, 'POST')
      await page.getByRole('button', { name: 'Criar' }).click()
      await expectToast(page, 'error', 'Erro ao criar o menu')
      await expect
        .soft(
          toast(page, 'error', 'Erro ao criar o menu').getByRole('button', {
            name: 'Tentar de novo',
          }),
        )
        .toBeVisible()
      await expect.soft(form.locator('#name')).toHaveValue(nm('Pagina'))
      await page.unrouteAll({ behavior: 'wait' })
      const before = posts()
      const pres = waitOk(page, 'POST', /^\/menu$/)
      await page.getByRole('button', { name: 'Criar' }).dblclick()
      const pr = await pres
      expect(pr.status()).toBe(201)
      const pageMenu = typed<MenuDoc & { url?: string; icon?: string }>(
        await pr.json(),
      )
      const pbody = typed<Record<string, unknown>>(pr.request().postDataJSON())
      expect.soft(pbody).toMatchObject({
        type: 'PAGE',
        parent: sep._id,
        visibility: { kind: 'PUBLIC', group: null },
      })
      expect.soft(pbody.icon, 'icone nao foi no payload').toBeTruthy()
      await expectToast(page, 'success', 'Menu criado')
      expect.soft(posts() - before, 'duplo clique criou dois menus').toBe(1)
      // Shows inside the parent in the sidebar, without F5; opens /pages/<slug>.
      const sepItem = sidebarItem(page, nm('Separador')).first()
      await sepItem.click()
      const menuItem = sidebarItem(page, nm('Pagina')).first()
      await expect(
        menuItem,
        'menu novo nao apareceu na sidebar sem F5',
      ).toBeVisible()
      await menuItem.click()
      await expect(page).toHaveURL(new RegExp(`/pages/${pageMenu.slug}`))
      await expect(page.getByTestId('custom-page')).toBeVisible()
      await expect
        .soft(page.getByRole('heading', { level: 1, name: nm('Pagina') }))
        .toBeVisible()
      await expect
        .soft(page.getByTestId('rich-editor-viewer'))
        .toContainText('Conteudo da pagina E2E')

      // Table: no table -> message; with e2e-alvo -> /tables/e2e-alvo.
      form = await openCreate()
      await form.locator('#name').fill(nm('Tabela'))
      await pickType(page, form, 'Tabela')
      await page.getByRole('button', { name: 'Criar' }).click()
      await expect.soft(form.getByText('Informe a tabela')).toBeVisible()
      await pickMenuTable(page, form, 'E2E Alvo')
      const tMenu = await submit(nm('Tabela'))
      await page.goto('/tables')
      await sidebarItem(page, nm('Tabela')).first().click()
      await expect.soft(page).toHaveURL(/\/tables\/e2e-alvo/)

      // Form: leads to the table's create form.
      form = await openCreate()
      await form.locator('#name').fill(nm('Form'))
      await pickType(page, form, 'Formulário')
      await pickMenuTable(page, form, 'E2E Alvo')
      await submit(nm('Form'))
      await page.goto('/tables')
      await sidebarItem(page, nm('Form')).first().click()
      // `/row/create` redirects on purpose to `/row/new`, where the create form
      // lives (routes/_private/tables/$slug/row/create/index.tsx).
      await expect.soft(page).toHaveURL(/\/tables\/e2e-alvo\/row\/new(\?|$)/)
      await expect.soft(page.getByTestId('create-row-page')).toBeVisible()

      // External link: empty, unsafe scheme, invalid and valid.
      form = await openCreate()
      await form.locator('#name').fill(nm('Link'))
      await pickType(page, form, 'Link Externo')
      const url = form.getByTestId('field-url-input').locator('input')
      await page.getByRole('button', { name: 'Criar' }).click()
      await expect.soft(form.getByText('Informe a URL')).toBeVisible()
      await url.fill('javascript:alert(1)')
      await page.getByRole('button', { name: 'Criar' }).click()
      await expect
        .soft(
          form.getByText('Informe um endereço http, https ou mailto'),
          'URL javascript: aceita',
        )
        .toBeVisible()
      await url.fill('nao-e-url')
      await page.getByRole('button', { name: 'Criar' }).click()
      await expect.soft(form.getByText('Informe uma URL válida')).toBeVisible()
      expect.soft(posts() - before - 3, 'URL invalida gerou POST').toBe(0)
      await url.fill('https://example.com/e2e')
      await submit(nm('Link'))
      const link = sidebarItem(page, nm('Link')).first()
      await expect.soft(link).toHaveAttribute('target', '_blank')
      await expect
        .soft(link)
        .toHaveAttribute('href', /^https:\/\/example\.com\/e2e/)

      // Extension module.
      form = await openCreate()
      await form.locator('#name').fill(nm('Modulo'))
      await pickType(page, form, 'Módulo de Extensão')
      await page.getByRole('button', { name: 'Criar' }).click()
      await expect
        .soft(form.getByText('Selecione um módulo de extensão'))
        .toBeVisible()
      await inner(form, 'extension-module-select').click()
      // The dashboard module was enabled at the start: the list has an option. The empty list is
      // MENU-01 without an enabled module, below.
      const opts = page.getByRole('option')
      await opts.first().click()
      await expect
        .soft(
          form.getByText('Selecione um módulo de extensão'),
          'erro nao some ao escolher (B-032)',
        )
        .toHaveCount(0)
      const mm = await submit(nm('Modulo'))
      await page.goto('/tables')
      await sidebarItem(page, nm('Modulo')).first().click()
      await expect.soft(page).toHaveURL(/\/e\/[^/]+\/[^/]+/)
      expect.soft(mm.type).toBe('EXTENSION_MODULE')

      // List: Tipo column with the labels.
      await gotoMenusSearch(page, tag)
      for (const label of [
        'Separador',
        'Página',
        'Tabela',
        'Formulário',
        'Link Externo',
      ])
        await expect
          .soft(
            page
              .getByTestId('data-table')
              .getByText(label, { exact: true })
              .first(),
          )
          .toBeVisible()
      expect.soft(tMenu.type).toBe('TABLE')
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await cleanupMenus(master, tag)
      await restoreDashboard()
      await master.dispose()
    }
  })

  test('MENU-01 extension module with no enabled module: the list says how to enable one', async ({
    page,
    errors,
  }) => {
    const master = await api('master')
    const active = await ok<Array<{ type: string }>>(
      await master.get('/extensions/active'),
    )
    await master.dispose()
    test.skip(
      active.some((e) => e.type === 'MODULE'),
      'ha modulo ativo nesta instalacao: a lista vazia nao aparece',
    )
    await page.goto('/menus/new')
    const form = page.getByTestId('create-menu-form')
    await expect(form).toBeVisible()
    await pickType(page, form, 'Módulo de Extensão')
    await inner(form, 'extension-module-select').click()
    await expect
      .soft(page.getByText('Nenhum módulo ativo. Ative um em /extensions.'))
      .toBeVisible()
    await page.keyboard.press('Escape')
    expect.soft(errors.unexpected()).toEqual([])
  })

  test('MENU-01d visibility "Ninguém": disappears from the sidebar of whoever is not MASTER', async ({
    page,
    browser,
    errors,
  }) => {
    const master = await api('master')
    const tag = uniq('')
    const m = await createTempMenu(master, {
      name: `${PREFIX} ${tag} Ninguem`,
      visibility: { kind: 'NOBODY', group: null },
    })
    const reg = await actorContext(browser, 'registered')
    try {
      await reg.page.goto('/tables')
      await expect(reg.page.getByTestId('app-sidebar')).toBeVisible()
      await expect.soft(sidebarItem(reg.page, m.name)).toHaveCount(0)
      await page.goto('/tables')
      const seen = await sidebarItem(page, m.name).count()
      test.info().annotations.push({
        type: 'info',
        description: `menu "Ninguém" visivel para MASTER: ${seen > 0}`,
      })
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await reg.context.close()
      await cleanupMenus(master, tag)
      await master.dispose()
    }
  })

  test('MENU-01e Back after "Novo" returns to the list', async ({
    page,
    errors,
  }) => {
    await page.goto('/menus')
    await page.getByTestId('create-menu-btn').click()
    await expect(page).toHaveURL(/\/menus\/new/)
    await page.goBack()
    await expect.soft(page).toHaveURL(/\/menus(\?|$)/)
    await expect.soft(page.getByTestId('menus-page')).toBeVisible()
    await page.getByTestId('create-menu-btn').click()
    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expect.soft(page).toHaveURL(/\/menus\?/)
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-MENU-006 F-MENU-008 F-MENU-027 F-MENU-028 F-MENU-056 F-MENU-057 F-MENU-058 F-MENU-062 F-MENU-063 F-MENU-065 F-PAGE-004
  test('MENU-02 edit Page menu (menu-update-form) and re-editing shows the saved value', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    const master = await api('master')
    const tag = uniq('')
    const parent = await createTempMenu(master, {
      name: `${PREFIX} ${tag} Pai`,
      type: 'SEPARATOR',
      html: null,
    })
    const pm = await createTempMenu(master, {
      name: `${PREFIX} ${tag} Doc`,
      html: '<p>Texto original</p>',
    })
    const newName = `${PREFIX} ${tag} Doc Editado`
    try {
      await gotoMenusSearch(page, tag)
      // Route skeleton (pendingComponent MenuFieldsUpdateSkeleton) with GET /menu/:id delayed.
      await page.route(
        (u) => u.pathname === `/menu/${pm._id}`,
        async (r) => {
          await new Promise((d) => setTimeout(d, 2_000))
          await r.fallback()
        },
      )
      await rowWith(page, pm.name).click()
      for (const l of [/^Tipo\s*\*/, 'Campo Específico', 'Menu Pai'])
        await expect
          .soft(
            page.getByText(l, { exact: true }).first(),
            `skeleton sem o rotulo ${l}`,
          )
          .toBeVisible()
      await page.unrouteAll({ behavior: 'wait' })
      await expect(page).toHaveURL(new RegExp(`/menus/${pm._id}$`))
      await expect(page.getByTestId('menu-detail-page')).toBeVisible()
      const view = page.getByTestId('menu-detail-view')
      for (const t of [
        'Informações do Menu',
        pm.name,
        'Página',
        'Padrão (ícone do tipo)',
        'Nenhum (raiz)',
        'Configuração',
        'Conteúdo da Página',
      ])
        await expect
          .soft(view.getByText(t, { exact: true }).first())
          .toBeVisible()
      await expect.soft(view.getByText('Texto original')).toBeVisible()

      await page.getByTestId('menu-edit-btn').click()
      const form = page.getByTestId('menu-update-form')
      await expect(form).toBeVisible()
      await form.locator('#name').fill(newName)
      const editor = form
        .getByTestId('field-editor')
        .locator('[contenteditable="true"]')
        .first()
      await editor.click()
      await page.keyboard.press('End')
      await page.keyboard.press('Control+b')
      await page.keyboard.type(' Negrito')
      // The combobox click below blurs the editor, which emits the value (`onBlur`).
      await comboPick(
        page,
        inner(form, 'field-menu-combobox'),
        `${tag} Pai`,
        new RegExp(`${tag} Pai`),
      )
      const patch = waitApi(page, 'PATCH', new RegExp(`/menu/${pm._id}$`))
      await page.getByTestId('menu-update-submit-btn').click()
      const pr = await patch
      expect(pr.status()).toBeLessThan(300)
      // Read the body now: after the reloads below the browser no longer holds it.
      const saved = typed<MenuDoc>(await pr.json())
      const body = typed<{ html: string; parent: string; name: string }>(
        pr.request().postDataJSON(),
      )
      expect.soft(body.parent).toBe(parent._id)
      // The page content is stored as the editor's JSON document: bold is a mark on the text.
      expect
        .soft(body.html)
        .toMatch(/"marks":\[\{"type":"bold"\}\],"text":" ?Negrito"/)
      await expectToast(page, 'success', 'Menu atualizado')
      await expect.soft(view.getByText(newName)).toBeVisible()
      await expect.soft(view.getByText(parent.name)).toBeVisible()

      // Re-editing shows the saved value (name, parent, content, visibility).
      await page.getByTestId('menu-edit-btn').click()
      await expect.soft(form.locator('#name')).toHaveValue(newName)
      await expect
        .soft(inner(form, 'field-menu-combobox'))
        .toHaveAttribute('placeholder', new RegExp(`${tag} Pai`))
      await expect
        .soft(form.getByTestId('field-editor'))
        .toContainText('Negrito')
      await expect
        .soft(
          form.getByTestId('field-permission-binding').getByRole('combobox'),
        )
        .toHaveAttribute('placeholder', /Todos \(Público\)/)
      await form.locator('#name').fill('Descartar')
      await page.getByTestId('menu-update-cancel-btn').click()
      await expect.soft(view.getByText(newName)).toBeVisible()
      await page.reload()
      await expect
        .soft(page.getByTestId('menu-detail-view').getByText(newName))
        .toBeVisible()

      // Sidebar reflects the new name without F5 (inside the parent).
      await page.goto('/menus')
      await expandSidebar(page)
      await sidebarItem(page, parent.name).first().click()
      await expect.soft(sidebarItem(page, newName)).toBeVisible()

      // The published page shows the sanitized bold.
      test.info().annotations.push({
        type: 'info',
        description: `slug do menu apos renomear: ${pm.slug} -> ${saved.slug}`,
      })
      await page.goto(`/pages/${saved.slug}`)
      await expect
        .soft(page.getByTestId('rich-editor-viewer').locator('strong, b'))
        .toContainText('Negrito')

      // Row menu "Editar"/"Visualizar"; "Voltar" footer.
      await gotoMenusSearch(page, tag)
      await rowAction(page, rowWith(page, newName), 'Editar')
      await expect.soft(page).toHaveURL(new RegExp(`/menus/${pm._id}/edit$`))
      await expect.soft(page.getByTestId('menu-update-form')).toBeVisible()
      await gotoMenusSearch(page, tag)
      await rowAction(page, rowWith(page, newName), 'Visualizar')
      await expect.soft(page.getByTestId('menu-detail-view')).toBeVisible()
      await page.getByRole('button', { name: 'Voltar' }).last().click()
      await expect.soft(page).toHaveURL(/\/menus\?/)
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await cleanupMenus(master, tag)
      await master.dispose()
    }
  })

  // covers: F-MENU-064
  // Script 0.12 on menu-update-form: empty and invalid SUBMITTED (message on the field, no PATCH) and
  // valid persisted after F5.
  test('MENU-02b edit External Link (menu-update-form): empty, invalid URL and valid persisted after F5', async ({
    page,
    errors,
  }) => {
    const master = await api('master')
    const tag = uniq('')
    const m = await createTempMenu(master, {
      name: `${PREFIX} ${tag} Link`,
      type: 'EXTERNAL',
      html: null,
      url: 'https://example.com/e2e-02b',
    })
    const newName = `${PREFIX} ${tag} Link Editado`
    const newUrl = 'https://example.com/e2e-02b-novo'
    try {
      await page.goto(`/menus/${m._id}`)
      await expect(page.getByTestId('menu-detail-view')).toBeVisible()
      await page.getByTestId('menu-edit-btn').click()
      const form = page.getByTestId('menu-update-form')
      await expect(form).toBeVisible()
      const patches = countRequests(
        page,
        'PATCH',
        new RegExp(`/menu/${m._id}$`),
      )

      await form.locator('#name').fill('')
      await page.getByTestId('menu-update-submit-btn').click()
      await expect
        .soft(
          form.getByText('Informe o nome'),
          'submit com nome vazio sem a mensagem',
        )
        .toBeVisible()

      await form.locator('#name').fill(newName)
      const url = form.getByTestId('field-url-input').locator('input')
      await url.fill('nao-e-url')
      await page.getByTestId('menu-update-submit-btn').click()
      await expect
        .soft(
          form.getByText('Informe uma URL válida'),
          'submit com URL invalida sem a mensagem',
        )
        .toBeVisible()
      // The message is the anchor: validation failed, so no PATCH left.
      expect.soft(patches(), 'form vazio/invalido fez PATCH').toBe(0)

      await url.fill(newUrl)
      const patch = waitApi(page, 'PATCH', new RegExp(`/menu/${m._id}$`))
      await page.getByTestId('menu-update-submit-btn').click()
      expect((await patch).status()).toBeLessThan(300)
      await expectToast(page, 'success', 'Menu atualizado')
      await page.reload()
      const view = page.getByTestId('menu-detail-view')
      await expect(view).toBeVisible()
      await expect
        .soft(view.getByText(newName).first(), 'F5: nome novo nao persistiu')
        .toBeVisible()
      await expect
        .soft(view.getByText(newUrl).first(), 'F5: URL nova nao persistiu')
        .toBeVisible()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await cleanupMenus(master, tag)
      await master.dispose()
    }
  })

  test('MENU-02a separator with children: type locked; the parent cannot be the menu itself', async ({
    page,
    errors,
  }) => {
    const master = await api('master')
    const tag = uniq('')
    const sep = await createTempMenu(master, {
      name: `${PREFIX} ${tag} Grupo`,
      type: 'SEPARATOR',
      html: null,
    })
    await createTempMenu(master, {
      name: `${PREFIX} ${tag} Filho`,
      parent: sep._id,
    })
    try {
      await page.goto(`/menus/${sep._id}/edit`)
      const form = page.getByTestId('menu-update-form')
      await expect(form).toBeVisible()
      await expect.soft(inner(form, 'field-menu-type-select')).toBeDisabled()
      await expect
        .soft(
          form.getByText(
            'Este separador possui submenus ativos e por isso o tipo não pode ser alterado.',
          ),
        )
        .toBeVisible()
      await expect.soft(page.getByTestId('menu-detail-view')).toHaveCount(0)
      // B-029: "Menu Pai" without excludeId allows picking the menu itself (cycle).
      const parentInput = inner(form, 'field-menu-combobox')
      await parentInput.click()
      await parentInput.fill(`${tag} Grupo`)
      await expect
        .soft(
          page.getByRole('option', { name: new RegExp(`${tag} Grupo`) }),
          'o proprio menu aparece como pai possivel',
        )
        .toHaveCount(0)
      await page.keyboard.press('Escape')
      await page.getByTestId('menu-update-cancel-btn').click()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await cleanupMenus(master, tag)
      await master.dispose()
    }
  })

  // covers: F-MENU-010 F-MENU-012 F-MENU-022 F-MENU-066 F-MENU-067 F-MENU-068 F-MENU-069 F-MENU-070 F-MENU-071 F-MENU-072
  test('MENU-03 sort the side menu (Ordenar menu lateral dialog)', async ({
    page,
    errors,
  }) => {
    errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ }) // reload after saving
    test.setTimeout(180_000)
    const master = await api('master')
    const tag = uniq('')
    const original = await allMenus(master)
    const a = await createTempMenu(master, {
      name: `${PREFIX} ${tag} A`,
      order: 900,
    })
    const b = await createTempMenu(master, {
      name: `${PREFIX} ${tag} B`,
      order: 901,
    })
    try {
      await page.goto('/menus')
      const btn = page.getByTestId('reorder-menus-btn')
      const d = page.getByRole('dialog', { name: 'Ordenar menu lateral' })
      // FE-023 fixed with `disablePointerDismissal`: the end of a drag counted as an outside
      // click and closed the dialog, losing the order. Cancel and Esc close; outside click does not.
      await btn.click()
      await expect(d).toBeVisible()
      await d.getByRole('button', { name: 'Cancelar' }).click()
      await expect.soft(d, 'Cancelar nao fechou').toBeHidden()
      await btn.click()
      await expect(d).toBeVisible()
      await page.keyboard.press('Escape')
      await expect.soft(d, 'Esc nao fechou').toBeHidden()
      await btn.click()
      await expect(d).toBeVisible()
      await clickOutside(page)
      // A dismiss flips the popup to `data-closed` in the click handler, before the exit
      // animation: readable right away, no fixed wait.
      await expect
        .soft(d, 'clique fora fechou o dialog de ordenar')
        .not.toHaveAttribute('data-closed')
      await expect
        .soft(d, 'clique fora fechou o dialog de ordenar')
        .toBeVisible()
      await expect.soft(d.getByText('Arraste para reordenar.')).toBeVisible()
      await d.getByRole('button', { name: 'Todos' }).click()
      await d.getByRole('button', { name: 'Raiz' }).click()

      const handleOf = (name: string): Locator =>
        d
          .getByText(name, { exact: true })
          .locator('xpath=../preceding-sibling::button[1]')
      const handleA = handleOf(a.name)
      const handleB = handleOf(b.name)
      const orderInDialog = async (): Promise<number> => {
        const txt = await d.innerText()
        return txt.indexOf(b.name) - txt.indexOf(a.name)
      }
      const drag = async (): Promise<void> => {
        await handleB.scrollIntoViewIfNeeded()
        const ba = defined(await handleA.boundingBox(), 'alca de arrasto de A')
        const bb = defined(await handleB.boundingBox(), 'alca de arrasto de B')
        // Drags B over A (mouse; PointerSensor with 5px distance).
        await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
        await page.mouse.down()
        await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2 - 8, {
          steps: 4,
        })
        await page.mouse.move(ba.x + ba.width / 2, ba.y + 3, { steps: 12 })
        await page.mouse.up()
        // Anchor: the order itself changing in the dialog, polled instead of a fixed wait.
        await expect
          .configure({ soft: true })
          .poll(orderInDialog, {
            message: 'arrastar com o mouse nao reordenou',
          })
          .toBeLessThan(0)
      }
      await drag()

      // "Restaurar" undoes without saving.
      await d.getByRole('button', { name: 'Restaurar' }).click()
      // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
      await page.waitForTimeout(300)
      // Finding: after a mouse drag, the next click inside the dialog closes it (without a prior drag,
      // "Restaurar" does not close). Reopens so the rest of the flow continues.
      await expect
        .soft(
          d,
          'o 1o clique depois de arrastar fecha o dialog (reorder-dialog.tsx)',
        )
        .toBeVisible()
      await reopenReorder(d, btn)
      expect
        .soft(await orderInDialog(), 'Restaurar nao desfez')
        .toBeGreaterThan(0)

      // Keyboard: Space picks up, arrow moves up, Space drops.
      await handleB.focus()
      // dnd-kit only switches the target after rendering the move: dropping right after the
      // arrow dropped the item onto itself. Anchor on the screen-reader announcements, now in
      // pt-BR by item label (lib/dnd.ts): "esta sobre <A>" before the drop, "foi solto"
      // after it. The live region is the `Accessibility` plugin's (@dnd-kit/dom).
      const live = page.locator('[id^="dnd-kit-announcement"]')
      await page.keyboard.press('Space')
      await expect.soft(live).toContainText(b.name)
      await page.keyboard.press('ArrowUp')
      await expect.soft(live).toContainText(`está sobre "${a.name}"`)
      await page.keyboard.press('Space')
      await expect.soft(live).toContainText(`foi solto sobre "${a.name}"`)
      expect
        .soft(
          await orderInDialog(),
          'reordenar pelo teclado (Espaco + setas) nao funcionou',
        )
        .toBeLessThan(0)
      await dragIfStillAfter(orderInDialog, drag)
      const pr = waitApi(page, 'PATCH', /\/menu\/reorder$/)
      await d.getByRole('button', { name: 'Salvar ordem' }).click()
      const r = await pr
      expect.soft(r.status()).toBeLessThan(300)
      const items = typed<{ items: Array<{ _id: string; order: number }> }>(
        r.request().postDataJSON(),
      ).items
      const oa = items.find((x) => x._id === a._id)?.order ?? 0
      const ob = items.find((x) => x._id === b._id)?.order ?? 0
      expect.soft(ob, 'B nao ficou antes de A no payload').toBeLessThan(oa)
      await expectToast(page, 'success', 'Ordem salva')
      await expect.soft(d).toBeHidden()
      // Sidebar in the new order without F5 and after F5.
      const sidebarOrder = async (): Promise<number> => {
        const txt = await page.getByTestId('app-sidebar').innerText()
        return txt.indexOf(b.name) - txt.indexOf(a.name)
      }
      expect
        .soft(await sidebarOrder(), 'sidebar nao reordenou sem F5')
        .toBeLessThan(0)
      await page.reload()
      // After F5 the sidebar menu list arrives through a client query: wait for both names.
      await expect(page.getByTestId('app-sidebar')).toContainText(a.name)
      expect
        .soft(await sidebarOrder(), 'sidebar perdeu a ordem no F5')
        .toBeLessThan(0)
      // "Posição" column (label) and hierarchical order of the list.
      await gotoMenusSearch(page, tag)
      await expect
        .soft(page.getByTestId('column-header-order-position').first())
        .toBeVisible()
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await master
        .patch('/menu/reorder', {
          data: {
            items: original.map((m) => ({
              _id: m._id,
              parent: idOf(m.parent),
              order: m.order ?? 0,
            })),
          },
        })
        .catch(() => null)
      await cleanupMenus(master, tag)
      await master.dispose()
    }
  })

  // covers: F-MENU-013 F-MENU-029
  test('MENU-04 home page: set from the row and sign-in lands on it', async ({
    page,
    browser,
    errors,
  }) => {
    test.setTimeout(120_000)
    const master = await api('master')
    const tag = uniq('')
    const previous = (await allMenus(master)).find((m) => m.isInitial)
    const m = await createTempMenu(master, {
      name: `${PREFIX} ${tag} Inicio`,
      html: '<p>Pagina inicial E2E</p>',
    })
    const sep = await createTempMenu(master, {
      name: `${PREFIX} ${tag} Sep`,
      type: 'SEPARATOR',
      html: null,
    })
    const u = await createTempUser(master, 'menu04')
    try {
      await gotoMenusSearch(page, tag)
      // A separator does not offer the option.
      await rowWith(page, sep.name)
        .getByRole('button', { name: 'Ações' })
        .click()
      await expect
        .soft(
          page.getByRole('menuitem', { name: 'Definir como página inicial' }),
        )
        .toHaveCount(0)
      await page.keyboard.press('Escape')
      try {
        const patch = waitApi(page, 'PATCH', new RegExp(`/menu/${m._id}$`))
        await rowAction(
          page,
          rowWith(page, m.name),
          'Definir como página inicial',
        )
        const pr = await patch
        expect.soft(pr.request().postDataJSON()).toEqual({ isInitial: true })
        await expectToast(page, 'success', 'Página inicial atualizada')
        await expect
          .soft(rowWith(page, m.name).getByText('Inicial'))
          .toBeVisible()
        await rowWith(page, m.name)
          .getByRole('button', { name: 'Ações' })
          .click()
        await expect
          .soft(page.getByRole('menuitem', { name: 'Página inicial atual' }))
          .toBeDisabled()
        await page.keyboard.press('Escape')
        // Sign-in lands on the home page.
        const anon = await actorContext(browser, 'anon')
        try {
          resetRateLimit()
          await uiLogin(anon.page, u.email, u.password)
          await expect
            .soft(anon.page)
            .toHaveURL(new RegExp(`/pages/${m.slug}`), { timeout: 15_000 })
        } finally {
          await anon.context.close()
        }
      } finally {
        await restoreInitialPage(master, previous, m)
      }
      expect.soft(errors.unexpected()).toEqual([])
    } finally {
      await destroyUser(master, u._id)
      await cleanupMenus(master, tag)
      await master.dispose()
    }
  })
})
