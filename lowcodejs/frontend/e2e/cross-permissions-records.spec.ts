import { apiAsActor, seed } from './support/api'
import { waitHydrated } from './support/auth'
import { APP_URL, WS_A } from './support/env'
import { defined, typed } from './support/narrow'
import {
  PRIVILEGED,
  allowPermissionNoise,
  areaActions,
  countDraftPosts,
  ensureMenuId,
  open,
  routeOutcome,
  shown,
} from './support/permissions'
import type { Who } from './support/permissions'
import { annotateWhen, expect, test } from './support/test'

/**
 * Permission matrix, PERM-04b to PERM-09: records, table settings, views,
 * area screens and extensions. PERM-01 to 04 are in `cross-permissions-matrix.spec.ts`; the
 * helpers, in `support/permissions.ts`.
 *
 * Permission matrix (docs/TEST-PLAN.md section 14, F-PERM-001..220). One table of cases
 * per area and a loop that generates one test per actor: opens the screen/action with whoever HAS and whoever DOES NOT HAVE the
 * capability and checks the matrix code (V visible, O hidden, R/ sign-in, R/t `/tables`, AN
 * "Acesso negado", ANt table access denied, NF 404). The route guard is not an authorization
 * boundary: what is tested here is what the SCREEN does (the API re-checks, and its 401/403 are expected).
 *
 * Actors (docs/USER-FLOWS.md 1.1): anon, registered (REG), manager (MAN), admin (ADM), master (MAS),
 * custom (REG + MANAGE_MENU, USE_CLONE_TABLE, CREATE_TABLE), t-owner/t-admin/t-editor on
 * `e2e-membros` (Owner, M-ADM, M-EDT), outsider (member of the other workspace only).
 */

// covers: F-PERM-060 F-PERM-125 F-PERM-127
test('PERM-04b survey (SURVEY): anonymous opens the form and does not create an immediate draft', async ({
  browser,
  errors,
}) => {
  allowPermissionNoise(errors)
  const { ctx, page } = await open(browser, 'anon')
  try {
    const posts: Array<string> = []
    page.on('request', (r) => {
      if (r.method() === 'POST' && /\/rows$/.test(new URL(r.url()).pathname))
        posts.push(r.url())
    })
    // Anonymous has no workspace cookie: without the /w prefix the request lands on the installation (404).
    await page.goto(`/w/${WS_A}/tables/e2e-pesquisa/row/new`)
    await waitHydrated(page)
    await expect
      .soft(
        page
          .getByTestId('auto-save-row-form')
          .or(page.locator('form').first())
          .first(),
        'F-PERM-125 formulario da pesquisa para anonimo',
      )
      .toBeVisible({ timeout: 30_000 })
    await expect.soft(page.getByTestId('access-denied-page')).toHaveCount(0)
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(1500)
    expect
      .soft(posts, 'F-PERM-127 anonimo nunca cria rascunho imediato')
      .toEqual([])
  } finally {
    await ctx.close()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// ------------------------------------------------------------------ 14.6 records
// covers: F-PERM-098 F-PERM-099 F-PERM-100 F-PERM-101 F-PERM-102 F-PERM-103 F-PERM-104 F-PERM-105 F-PERM-106
// covers: F-PERM-107 F-PERM-108 F-PERM-109 F-PERM-110 F-PERM-111 F-PERM-112 F-PERM-113 F-PERM-114 F-PERM-115
// covers: F-PERM-117 F-PERM-118 F-PERM-119 F-PERM-120 F-PERM-121 F-PERM-122 F-PERM-123 F-PERM-124 F-PERM-125
// covers: F-PERM-126 F-PERM-127 F-PERM-128 F-PERM-129 F-PERM-130 F-PERM-217
const casos3: Array<Who> = ['registered', 'master']
for (const who of casos3) {
  test(`PERM-05 records: list columns, gallery, detail and forms as ${who}`, async ({
    browser,
    errors,
  }) => {
    test.setTimeout(240_000)
    allowPermissionNoise(errors)
    const priv = who === 'master'
    const { ctx, page } = await open(browser, who)
    try {
      // List (e2e-alvo, Restricted).
      await page.goto('/tables/e2e-alvo')
      await waitHydrated(page)
      const list = page.getByTestId('table-list-view')
      await expect(list).toBeVisible({ timeout: 30_000 })
      expect
        .soft(
          await shown(list.getByRole('checkbox').first()),
          `F-PERM-098 selecao (${who})`,
        )
        .toBe(priv)
      expect
        .soft(
          await shown(list.getByRole('button', { name: 'Ações' })),
          `F-PERM-099 coluna _actions (${who})`,
        )
        .toBe(priv)
      expect
        .soft(
          await shown(list.getByRole('link', { name: 'Novo campo' })),
          `F-PERM-100 Novo campo (${who})`,
        )
        .toBe(priv)
      // Record detail: edit/trash only with UPDATE_ROW.
      const rowId = seed().tables['e2e-alvo']?.rows[0]
      await page.goto(`/tables/e2e-alvo/row/${rowId}`)
      await waitHydrated(page)
      await expect(
        page
          .getByTestId('row-detail-page')
          .or(page.getByTestId('row-detail-view'))
          .first(),
      ).toBeVisible({ timeout: 30_000 })
      expect
        .soft(
          await shown(page.getByTestId('row-edit-btn')),
          `F-PERM-117 Editar (${who})`,
        )
        .toBe(priv)
      expect
        .soft(
          await shown(
            page.getByRole('button', { name: 'Enviar para lixeira' }),
          ),
          `F-PERM-118 lixeira (${who})`,
        )
        .toBe(priv)
      // Gallery (Restricted): "Ações" menu > Visualizar always, Editar only with UPDATE_ROW; "Registro" card.
      await page.goto('/tables/e2e-galeria')
      await waitHydrated(page)
      const grid = page.getByTestId('table-grid-view')
      await expect(grid).toBeVisible({ timeout: 30_000 })
      await grid.getByRole('button', { name: 'Ações' }).first().click()
      await expect
        .soft(
          page.getByRole('menuitem', { name: 'Visualizar' }),
          `F-PERM-107 (${who})`,
        )
        .toBeVisible()
      expect
        .soft(
          await shown(page.getByRole('menuitem', { name: 'Editar' })),
          `F-PERM-108 (${who})`,
        )
        .toBe(priv)
      await page.keyboard.press('Escape')
      expect
        .soft(
          await shown(grid.getByRole('checkbox').first()),
          `F-PERM-110 checkbox (${who})`,
        )
        .toBe(priv)
      expect
        .soft(
          await shown(grid.getByText(/^Registro$/)),
          `F-PERM-111 card Registro (${who})`,
        )
        .toBe(priv)
    } finally {
      await ctx.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
}

test('PERM-05 row menu and bulk bar as master', async ({ browser, errors }) => {
  allowPermissionNoise(errors)
  const { ctx, page } = await open(browser, 'master')
  try {
    await page.goto('/tables/e2e-alvo')
    await waitHydrated(page)
    const list = page.getByTestId('table-list-view')
    await expect(list).toBeVisible({ timeout: 30_000 })
    await list.getByRole('button', { name: 'Ações' }).first().click()
    await expect
      .soft(page.getByRole('menuitem', { name: 'Visualizar' }), 'F-PERM-101')
      .toBeVisible()
    await expect
      .soft(page.getByRole('menuitem', { name: 'Editar' }), 'F-PERM-102')
      .toBeVisible()
    await expect
      .soft(
        page.getByRole('menuitem', { name: 'Enviar para lixeira' }),
        'F-PERM-103',
      )
      .toBeVisible()
    await page.keyboard.press('Escape')
    // Selection turns on the bulk bar (F-PERM-112/115).
    await list.getByRole('checkbox').nth(1).check()
    await expect
      .soft(
        page.getByRole('button', { name: 'Editar campo', exact: true }),
        'F-PERM-115 lote editar campo',
      )
      .toBeVisible()
    await list.getByRole('checkbox').nth(1).uncheck()
  } finally {
    await ctx.close()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

test('PERM-05 without UPDATE_ROW/CREATE_ROW as registered: "Abrir registro", edit and new form denied', async ({
  browser,
  errors,
}) => {
  test.setTimeout(120_000)
  allowPermissionNoise(errors)
  const { ctx, page } = await open(browser, 'registered')
  try {
    await page.goto('/tables/e2e-alvo')
    await waitHydrated(page)
    const list = page.getByTestId('table-list-view')
    await expect(list).toBeVisible({ timeout: 30_000 })
    expect
      .soft(
        await shown(list.getByRole('link', { name: 'Abrir registro' })),
        'F-PERM-099 sem acoes vira "Abrir registro"',
      )
      .toBe(true)
    // Edit form without UPDATE_ROW → Acesso negado (F-PERM-126).
    const rowId = seed().tables['e2e-alvo']?.rows[0]
    const got = await routeOutcome(page, `/tables/e2e-alvo/row/${rowId}/edit`)
    expect.soft(got, 'F-PERM-126 edicao sem UPDATE_ROW').toBe('AN')
    // New form without CREATE_ROW → Acesso negado (F-PERM-125), without creating a draft.
    const posts = countDraftPosts(page)
    const got2 = await routeOutcome(page, '/tables/e2e-alvo/row/new')
    expect.soft(got2, 'F-PERM-125 formulario novo sem CREATE_ROW').toBe('AN')
    expect.soft(posts, 'sem rascunho sem CREATE_ROW').toEqual([])
  } finally {
    await ctx.close()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// ------------------------------------------------------------------ 14.7 settings (menu)
// covers: F-PERM-132 F-PERM-133 F-PERM-134 F-PERM-135 F-PERM-136 F-PERM-137 F-PERM-138 F-PERM-139 F-PERM-140
// covers: F-PERM-141 F-PERM-142 F-PERM-144 F-PERM-145 F-PERM-146 F-PERM-147 F-PERM-149 F-PERM-151 F-PERM-152
// covers: F-PERM-153 F-PERM-154 F-PERM-218 F-PERM-219 F-HTTP-037
test('PERM-06 table settings: "Configuração" menu items and detail/methods/field screens (master x registered)', async ({
  browser,
  errors,
}) => {
  test.setTimeout(240_000)
  allowPermissionNoise(errors)
  const m = await open(browser, 'master')
  try {
    await m.page.goto('/tables/e2e-alvo')
    await waitHydrated(m.page)
    await m.page
      .getByRole('button', { name: 'Configuração', exact: true })
      .click()
    for (const item of [
      'Novo campo',
      'Gerenciar campos',
      'Editar tabela',
      'Métodos',
      'Informações da API',
      'Gerar código embed',
    ]) {
      await expect
        .soft(
          m.page.getByRole('menuitem', { name: item }).first(),
          `master ve "${item}"`,
        )
        .toBeVisible()
    }
    await expect
      .soft(
        m.page.getByRole('menuitem', { name: 'Conectar IA' }),
        'F-PERM-141 Conectar IA so no KANBAN',
      )
      .toHaveCount(0)
    await m.page.keyboard.press('Escape')
    // Table detail: Editar (F-PERM-147).
    expect.soft(await routeOutcome(m.page, '/tables/e2e-alvo/detail')).toBe('V')
    await expect
      .soft(m.page.getByTestId('table-edit-btn'), 'F-PERM-147')
      .toBeVisible()
    // Methods: Salvar (F-PERM-149).
    expect
      .soft(await routeOutcome(m.page, '/tables/e2e-alvo/methods'))
      .toBe('V')
    await expect
      .soft(m.page.getByTestId('methods-submit-btn'), 'F-PERM-149')
      .toBeVisible({ timeout: 30_000 })
    // Field: Editar (F-PERM-151/152).
    const api = await apiAsActor('master')
    const field = defined(
      typed<{ fields: Array<{ _id: string; slug: string }> }>(
        await (await api.get('/tables/e2e-alvo')).json(),
      ).fields.find((f) => f.slug === 'codigo'),
      'campo codigo semeado na e2e-alvo',
    )
    await api.dispose()
    expect
      .soft(await routeOutcome(m.page, `/tables/e2e-alvo/field/${field._id}`))
      .toBe('V')
    await expect
      .soft(m.page.getByTestId('field-edit-btn'), 'F-PERM-152')
      .toBeVisible({ timeout: 30_000 })
    const r = await open(browser, 'registered')
    expect
      .soft(
        await routeOutcome(r.page, `/tables/e2e-alvo/field/${field._id}`),
        'F-PERM-151 sem UPDATE_FIELD',
      )
      .toBe('R/t')
    await r.ctx.close()
    // Kanban: "Conectar IA" shows with UPDATE_TABLE + UPDATE_ROW (F-PERM-141).
    await m.page.goto('/tables/e2e-kanban')
    await waitHydrated(m.page)
    await m.page
      .getByRole('button', { name: 'Configuração', exact: true })
      .click()
    await expect
      .soft(
        m.page.getByRole('menuitem', { name: 'Conectar IA' }),
        'F-PERM-141 no kanban',
      )
      .toBeVisible()
    await m.page.keyboard.press('Escape')
    test.info().annotations.push({
      type: 'cobertura',
      description:
        'F-HTTP-037 (segredo do agente sai do MutationCache pelo gcTime curto) nao e observavel pela tela; o item "Conectar IA" que o gera foi conferido acima.',
    })
  } finally {
    await m.ctx.close()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// ------------------------------------------------------------------ 14.8 visualizacoes
// covers: F-PERM-155 F-PERM-156 F-PERM-157 F-PERM-158 F-PERM-159 F-PERM-160 F-PERM-161 F-PERM-162 F-PERM-163
// covers: F-PERM-164 F-PERM-165 F-PERM-166 F-PERM-167 F-PERM-168 F-PERM-169 F-PERM-170 F-PERM-171 F-PERM-172
const casos4: Array<Who> = ['registered', 'admin', 'master']
for (const who of casos4) {
  test(`PERM-07 views with their own gating (kanban, document, forum, calendar) as ${who}`, async ({
    browser,
    errors,
  }) => {
    test.setTimeout(240_000)
    allowPermissionNoise(errors)
    const priv = who !== 'registered'
    const { ctx, page } = await open(browser, who)
    try {
      // Kanban (Open): add card/list without gating; in the dialog, Editar/Excluir only with UPDATE_ROW.
      await page.goto('/tables/e2e-kanban')
      await waitHydrated(page)
      await expect(
        page.locator('[data-slot="kanban-card"]').first(),
      ).toBeVisible({ timeout: 30_000 })
      await expect
        .soft(page.getByText('Adicionar card').first(), `F-PERM-155 (${who})`)
        .toBeVisible()
      // The template leaves the list field unlocked (kanban-template.ts): a new list is a field
      // update, so "Adicionar outra lista" shows only for whoever has UPDATE_FIELD
      // (table-kanban-view.tsx `listEditable`); the registered member got a 403.
      expect
        .soft(
          await shown(
            page.getByRole('button', { name: 'Adicionar outra lista' }),
          ),
          `F-PERM-155 lista so para quem edita campos (${who})`,
        )
        .toBe(priv)
      // Click on the title corner: the center of the "Abrir" overlay lands on the date button (kanban-card.tsx:143-160).
      await page
        .locator('[data-slot="kanban-card"]')
        .first()
        .getByRole('button', { name: /^Abrir / })
        .first()
        .click({ position: { x: 16, y: 16 } })
      const dlg = page.getByTestId('kanban-row-dialog')
      await expect(dlg).toBeVisible({ timeout: 20_000 })
      expect
        .soft(
          await shown(
            dlg.getByRole('link', { name: 'Visualizar', exact: true }),
          ),
          `F-PERM-158 (${who})`,
        )
        .toBe(true)
      expect
        .soft(
          await shown(dlg.getByTestId('kanban-edit-btn')),
          `F-PERM-159 (${who})`,
        )
        .toBe(priv)
      expect
        .soft(
          await shown(
            dlg.getByRole('button', { name: 'Duplicar', exact: true }),
          ),
          `F-PERM-161 sem gating (${who})`,
        )
        .toBe(true)
      expect
        .soft(
          await shown(dlg.getByTestId('kanban-delete-btn')),
          `F-PERM-162 (${who})`,
        )
        .toBe(priv)
      await page.keyboard.press('Escape')
      // Document (Restricted).
      await page.goto('/tables/e2e-documento')
      await waitHydrated(page)
      await expect(page.getByTestId('table-document-view')).toBeVisible({
        timeout: 30_000,
      })
      expect
        .soft(
          await shown(
            page.getByRole('link', { name: 'Adicionar registro nesta seção' }),
          ),
          `F-PERM-163 (${who})`,
        )
        .toBe(priv)
      // Forum: "Adicionar canal" only owner/member OWNER|ADMIN — does NOT consider privileged users (master is the owner: it created the table).
      await page.goto('/tables/e2e-forum')
      await waitHydrated(page)
      await expect(page.getByTestId('table-forum-view')).toBeVisible({
        timeout: 30_000,
      })
      expect
        .soft(
          await shown(page.getByRole('button', { name: 'Adicionar canal' })),
          `F-PERM-167 (${who})`,
        )
        .toBe(who === 'master')
      annotateWhen(who === 'admin', {
        type: 'perm',
        description:
          'F-PERM-167: ADMINISTRATOR nao ve "Adicionar canal" (so dono/membro OWNER|ADMIN).',
      })
      // Calendar: "Novo agendamento" follows the table permission since e7590792b, and
      // e2e-calendario is RESTRICTED: the registered member does not create there.
      await page.goto('/tables/e2e-calendario')
      await waitHydrated(page)
      await expect(page.getByTestId('table-calendar-view')).toBeVisible({
        timeout: 30_000,
      })
      expect
        .soft(
          await shown(page.getByText('Novo agendamento').first()),
          `F-PERM-171 (${who})`,
        )
        .toBe(priv)
    } finally {
      await ctx.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
}

// covers: F-PERM-001 F-PERM-002 F-PERM-173 F-PERM-174 F-PERM-175 F-PERM-176 F-PERM-177 F-PERM-178 F-PERM-179
// covers: F-PERM-180 F-PERM-181 F-PERM-182 F-PERM-183 F-PERM-184 F-PERM-185 F-PERM-186 F-PERM-187 F-PERM-188
// covers: F-PERM-189 F-PERM-190 F-PERM-191 F-PERM-192 F-PERM-193 F-PERM-194 F-PERM-195 F-PERM-196 F-PERM-197
// covers: F-PERM-198 F-PERM-199 F-PERM-200 F-PERM-201 F-PERM-202 F-PERM-203
const casos5: Array<Who> = ['admin', 'master', 'custom']
for (const who of casos5) {
  test(`PERM-08 internal actions of the area screens as ${who}`, async ({
    browser,
    errors,
  }) => {
    test.setTimeout(240_000)
    allowPermissionNoise(errors)
    const { ctx, page } = await open(browser, who)
    const results: Array<string> = []
    try {
      for (const a of await areaActions(page, who)) {
        results.push(a.line)
        expect.soft(a.seen, a.message).toBe(a.shouldSee)
      }
    } finally {
      await test.info().attach(`perm-08-${who}.txt`, {
        body: results.join('\n'),
        contentType: 'text/plain',
      })
      await ctx.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
}

// User detail (ADM/MAS): Editar always, Excluir permanentemente master only (F-PERM-180/181).
for (const who of PRIVILEGED) {
  test(`PERM-08 user detail as ${who}`, async ({ browser, errors }) => {
    allowPermissionNoise(errors)
    const { ctx, page } = await open(browser, who)
    try {
      await routeOutcome(page, `/users/${seed().users.registered}`)
      await expect
        .soft(page.getByTestId('user-edit-btn'), `F-PERM-180 (${who})`)
        .toBeVisible()
      expect
        .soft(
          await shown(page.getByTestId('user-delete-btn')),
          `F-PERM-181 (${who})`,
        )
        .toBe(false) // only in the trash
    } finally {
      await ctx.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
}

// Menu detail: no master gating (F-PERM-195).
for (const who of casos5) {
  test(`PERM-08 menu detail as ${who}`, async ({ browser, errors }) => {
    allowPermissionNoise(errors)
    const id = await ensureMenuId()
    test.skip(id === '', 'nenhum menu cadastrado')
    const { ctx, page } = await open(browser, who)
    try {
      await routeOutcome(page, `/menus/${id}`)
      const canSee = await shown(
        page
          .getByTestId('menu-trash-btn')
          .or(page.getByTestId('menu-delete-btn'))
          .first(),
      )
      test.info().annotations.push({
        type: 'perm',
        description: `F-PERM-195 /menus/:id como ${who}: ${(canSee && 'V') || 'O'}`,
      })
      annotateWhen(who === 'custom' && canSee, {
        type: 'perm',
        description:
          'F-PERM-195: custom (so MANAGE_MENU) ve enviar/excluir no detalhe do menu (sem gating de master).',
      })
    } finally {
      await ctx.close()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
}

// Master settings and extensions (F-PERM-202, F-PERM-197/198/199).
test('PERM-08 settings and extensions as master', async ({
  browser,
  errors,
}) => {
  allowPermissionNoise(errors)
  const { ctx, page } = await open(browser, 'master')
  try {
    await routeOutcome(page, '/settings')
    await expect
      .soft(page.getByText(/Nome do sistema|Identidade/).first(), 'F-PERM-202')
      .toBeVisible()
    await routeOutcome(page, '/extensions')
    await expect
      .soft(
        page
          .locator(
            '[data-testid^="extension-toggle-"], [data-testid^="extension-table-toggle-"]',
          )
          .first(),
        'F-PERM-197',
      )
      .toBeVisible()
  } finally {
    await ctx.close()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// ------------------------------------------------------------------ 14.10 extensions (internal gating)
// covers: F-PERM-010 F-PERM-017 F-PERM-054 F-PERM-211 F-PERM-213 F-PERM-216 F-PERM-220 F-PERM-014 F-SSR-006
test('PERM-09 extensions and workspace links: repository "Instalar" button, plugins only when signed in and /w for a non-member', async ({
  browser,
  errors,
}) => {
  test.setTimeout(180_000)
  allowPermissionNoise(errors)
  const r = await open(browser, 'registered')
  try {
    // /w/<workspace>/<rest> of a non-member (another workspace) → /tables without saying whether it exists.
    const w = await routeOutcome(r.page, `/w/${seed().WS_B}/tables`)
    expect
      .soft(
        ['R/t', 'V'].includes(w),
        `F-PERM-017 nao-membro em /w/<B> vai para /tables (${w})`,
      )
      .toBe(true)
    expect
      .soft(r.page.url(), 'nao troca para o ambiente B')
      .not.toContain(seed().WS_B)
    // Member: /w/<A>/<rest> writes the cookie and reloads on the real path; leading slashes do not become an open redirect.
    await r.page.goto(`/w/${seed().WS_A}/tables/e2e-alvo`)
    await r.page
      .waitForURL((u) => u.pathname === '/tables/e2e-alvo', { timeout: 30_000 })
      .catch(() => null)
    expect
      .soft(
        new URL(r.page.url()).pathname,
        'membro entra pelo link do ambiente',
      )
      .toBe('/tables/e2e-alvo')
    await r.page.goto(`/w/${seed().WS_A}//evil.example.com/x`)
    await r.page.waitForLoadState('load')
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await r.page.waitForTimeout(1500)
    expect
      .soft(new URL(r.page.url()).origin, 'sem redirecionamento aberto')
      .toBe(new URL(APP_URL).origin)
  } finally {
    await r.ctx.close()
  }
  // Anonymous never sees a table plugin (F-PERM-216).
  const a = await open(browser, 'anon')
  try {
    await a.page.goto(`/w/${WS_A}/tables/e2e-publica`)
    await waitHydrated(a.page)
    await expect(a.page.getByTestId('table-detail-page')).toBeVisible({
      timeout: 30_000,
    })
    expect
      .soft(
        await shown(a.page.getByTestId('plugin-print-table')),
        'F-PERM-216 anonimo',
      )
      .toBe(false)
    expect
      .soft(
        await shown(a.page.getByTestId('plugin-copy-record-link')),
        'F-PERM-217 anonimo',
      )
      .toBe(false)
  } finally {
    await a.ctx.close()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// Repository as registered: "Instalar" disabled (without USE_TABLE_IMPORT_EXPORT).
// covers: F-PERM-211
test('PERM-09 repository: "Instalar" disabled for registered', async ({
  browser,
  errors,
}) => {
  allowPermissionNoise(errors)
  const r = await open(browser, 'registered')
  try {
    const got = await routeOutcome(r.page, '/e/core/repository')
    test.skip(got !== 'V', `repositorio nao abriu para REG (${got})`)
    const install = r.page.getByRole('button', { name: /Instalar/ }).first()
    test.skip(
      !(await shown(install)),
      'F-PERM-211: catalogo remoto sem cards (sem internet/repositorio)',
    )
    await expect
      .soft(install, 'F-PERM-211 Instalar desabilitado para REG')
      .toBeDisabled()
  } finally {
    await r.ctx.close()
  }
})
