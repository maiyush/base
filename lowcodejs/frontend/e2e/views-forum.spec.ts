import type { Locator } from '@playwright/test'

import { statePath } from './support/actors'
import { BELL_NAME } from './support/admin'
import {
  apiAsActor,
  createRow,
  listRows,
  master,
  ok,
  putTable,
  seed,
} from './support/api'
import { waitHydrated } from './support/auth'
import {
  alertDialog,
  allowShellDups,
  exerciseAlertDialog,
  exerciseDialogClose,
  force500,
  toast,
  waitApi,
} from './support/base-ui'
import { trackCoverageGaps } from './support/coverage-gaps'
import { typed } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import { dropTable } from './support/tables'
import { expect, test } from './support/test'
import {
  FORUM_SLUG,
  allowViewNoise,
  channelBtn,
  channelName,
  channelRow,
  cloneTemplate,
  composerEditor,
  dropRows,
  gotoTable,
  openTableFromMenu,
  postMessage,
  publicChannel,
  roundTripStyle,
  selectChannel,
  trackWrites,
} from './support/views'

/**
 * VIEW-FORUM-01..04 (docs/USER-FLOWS.md 2.15) — forum (`TVW/table-forum-view.tsx`, `-components/forum/*`).
 * Each record is a channel; the name (`canal`) is ALPHA_NUMERIC. Channels and messages created here
 * get a unique name and are deleted at the end; whatever changes the structure goes on a FORUM_TEMPLATE copy.
 */
test.use({ storageState: statePath('master') })

test.beforeEach(async ({ page, errors }) => {
  // Complementary recorder (confirmation AlertDialog and Base UI Select), see support/coverage-gaps.ts.
  await trackCoverageGaps(page)
  // Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
  // findings measured in tests/cross; here they are noise for the test measuring its own flow.
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
  allowViewNoise(errors)
})

test.afterAll(async () => {
  const api = await master()
  const res = await api.get('/tables/paginated', {
    params: { page: 1, perPage: 50, name: 'E2E VF ' },
  })
  if (res.ok()) {
    const body = typed<{ data: Array<{ slug: string; name: string }> }>(
      await res.json(),
    )
    for (const x of body.data.filter((d) => d.name.startsWith('E2E VF ')))
      await dropTable(api, x.slug)
  }
  await api.dispose()
})

// covers: F-VIEW-007 F-TV-024 F-FORUM-001 F-FORUM-002 F-FORUM-005 F-FORUM-008 F-FORUM-009 F-FORUM-010 F-FORUM-011
// covers: F-FORUM-012 F-FORUM-015 F-FORUM-016 F-FORUM-017 F-FORUM-018 F-FORUM-020 F-FORUM-021 F-FORUM-022 F-FORUM-023
// covers: F-FORUM-024 F-FORUM-025 F-FORUM-026 F-FORUM-027 F-FORUM-051 F-FORUM-028
test('VIEW-FORUM-01 form routes/_private/tables/$slug/-components/forum/forum-channel-dialog.tsx: channels (create, edit, private, delete, sidebar)', async ({
  page,
  errors,
  a11y,
}) => {
  const api = await master()
  const created: Array<string> = []
  try {
    await page.route(/\/tables\/e2e-forum\/rows\/paginated/, async (route) => {
      await new Promise((r) => setTimeout(r, 1200))
      await route.continue()
    })
    await openTableFromMenu(page, 'E2E Forum')
    await expect
      .soft(page.locator('[data-slot="skeleton"]').first())
      .toBeVisible()
    await expect(page.getByTestId('table-forum-view')).toBeVisible({
      timeout: 30_000,
    })
    // The only page route here; ignoreErrors because the 1200 ms handler may still be pending.
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    const sidebar = page.getByTestId('forum-sidebar')
    await expect.soft(sidebar.getByText('Canais')).toBeVisible()
    // Initial active channel = first accessible one.
    await expect
      .soft(page.getByTestId('forum-header'))
      .not.toContainText(/^Canal$/)
    await a11y('view-forum')

    // Ocultar/mostrar sidebar.
    await sidebar.getByRole('button', { name: 'Ocultar sidebar' }).click()
    await expect.soft(sidebar.getByText('Canais')).toBeHidden()
    await sidebar.getByRole('button', { name: 'Mostrar sidebar' }).click()
    await expect.soft(sidebar.getByText('Canais')).toBeVisible()

    // "Novo canal" dialog: Cancelar / Esc / outside.
    const openNew = async (): Promise<void> => {
      await sidebar.getByRole('button', { name: 'Adicionar canal' }).click()
    }
    await exerciseDialogClose(page, openNew, 'Novo canal')
    await openNew()
    const d = page.getByTestId('forum-create-channel-dialog')
    await expect(d).toBeVisible()
    await expect
      .soft(d.getByText('Crie um canal para organizar as mensagens.'))
      .toBeVisible()
    await expect.soft(d.getByLabel('Nome')).toBeFocused()
    // Empty / whitespace only: "Criar" disabled (no validation message is drawn).
    await expect.soft(d.getByRole('button', { name: 'Criar' })).toBeDisabled()
    await d.getByLabel('Nome').fill('   ')
    await expect.soft(d.getByRole('button', { name: 'Criar' })).toBeDisabled()
    // Invalid: the server rejects (422) -> toast and the dialog stays open. The ALPHA_NUMERIC format
    // has no regex on the record (free text, payload-validator.service.ts): "Canal com espaco"
    // is accepted, so the rejection is simulated.
    errors.allow({
      kind: 'http',
      status: 422,
      url: /\/tables\/e2e-forum\/rows$/,
    })
    errors.allow({ kind: 'toast-error', text: /Erro ao criar canal/ })
    const rows422 = (u: URL): boolean =>
      /\/tables\/e2e-forum\/rows$/.test(u.pathname)
    await page.route(rows422, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback()
      await route.fulfill({
        status: 422,
        json: {
          message: 'Requisição inválida',
          status: 422,
          code: 'VALIDATION_ERROR',
          errors: { canal: 'Valor inválido' },
        },
      })
    })
    await d.getByLabel('Nome').fill('Canal com espaco')
    const bad = waitApi(page, 'POST', /\/tables\/e2e-forum\/rows$/)
    await d.getByRole('button', { name: 'Criar' }).click()
    expect.soft((await bad).status()).toBe(422)
    await expect.soft(toast(page, 'error', 'Erro ao criar canal')).toBeVisible()
    await expect.soft(d, 'dialog fechou apos erro').toBeVisible()
    await page.unroute(rows422)

    // Valid and public.
    const name = channelName()
    await d.getByLabel('Nome').fill(name)
    await d.getByLabel('Descrição').fill('Canal publico E2E')
    const post = waitApi(page, 'POST', /\/tables\/e2e-forum\/rows$/)
    await d.getByRole('button', { name: 'Criar' }).click()
    const res = await post
    expect(res.status()).toBe(201)
    created.push(typed<{ _id: string }>(await res.json())._id)
    expect.soft(res.request().postDataJSON()).toMatchObject({
      canal: name,
      descricao: 'Canal publico E2E',
      privacidade: ['publico'],
    })
    await expect.soft(toast(page, 'success', 'Canal criado')).toBeVisible()
    await expect(channelBtn(page, name)).toBeVisible()
    await expect.soft(page.getByTestId('forum-header')).toContainText(name)
    await expect
      .soft(page.getByTestId('forum-header'))
      .toContainText('Canal publico E2E')

    // Private with members (multiple combobox): only members see it.
    await openNew()
    const priv = channelName()
    await d.getByLabel('Nome').fill(priv)
    await d.getByRole('combobox').first().click()
    await page.getByRole('option', { name: 'Privado' }).click()
    const members = d.getByTestId('forum-user-multi-select')
    await expect(members).toBeVisible()
    await members.getByRole('combobox').click()
    await members.getByRole('combobox').fill('Editor')
    await page.getByRole('option', { name: /Editor Tabela/ }).click()
    await expect
      .soft(
        d
          .getByRole('button', { name: 'Editor Tabela' })
          .or(d.getByLabel('Editor Tabela'))
          .first(),
      )
      .toBeVisible()
    const post2 = waitApi(page, 'POST', /\/tables\/e2e-forum\/rows$/)
    await d.getByLabel('Nome').click()
    await d.getByRole('button', { name: 'Criar' }).click()
    const r2 = await post2
    created.push(typed<{ _id: string }>(await r2.json())._id)
    expect.soft(r2.request().postDataJSON()).toMatchObject({
      canal: priv,
      privacidade: ['privado'],
      membros: [seed().users['t-editor']],
    })

    // Edit channel (hover on the item): initial values; Salvar -> PUT.
    await channelBtn(page, name).hover()
    await channelRow(page, name)
      .getByRole('button', { name: 'Editar canal' })
      .click()
    const e = page.getByTestId('forum-edit-channel-dialog')
    await expect(e).toBeVisible()
    await expect
      .soft(e.getByText('Atualize o nome e a descrição do canal.'))
      .toBeVisible()
    await expect.soft(e.getByLabel('Nome')).toHaveValue(name)
    await e.getByLabel('Descrição').fill('Descricao editada')
    const put = waitApi(page, 'PUT', /\/tables\/e2e-forum\/rows\/[0-9a-f]{24}$/)
    await e.getByRole('button', { name: 'Salvar' }).click()
    expect.soft((await put).status()).toBeLessThan(300)
    await expect.soft(toast(page, 'success', 'Canal atualizado')).toBeVisible()
    await page.reload()
    await waitHydrated(page)
    await selectChannel(page, name)
    await expect
      .soft(page.getByTestId('forum-header'))
      .toContainText('Descricao editada')
    await channelBtn(page, name).hover()
    await channelRow(page, name)
      .getByRole('button', { name: 'Editar canal' })
      .click()
    await expect
      .soft(
        page.getByTestId('forum-edit-channel-dialog').getByLabel('Descrição'),
      )
      .toHaveValue('Descricao editada')
    await page.keyboard.press('Escape')

    // Delete channel: AlertDialog (Esc/outside do not close) -> permanent DELETE.
    const openDel = async (): Promise<void> => {
      await channelBtn(page, name).hover()
      await channelRow(page, name)
        .getByRole('button', { name: 'Excluir canal' })
        .click()
    }
    const a = await exerciseAlertDialog(page, openDel, `Excluir ${name}?`, {
      leaveOpen: true,
    })
    await expect
      .soft(
        a.getByText(
          'As mensagens do canal serão removidas junto. Essa ação não pode ser desfeita.',
        ),
      )
      .toBeVisible()
    const del = waitApi(
      page,
      'DELETE',
      /\/tables\/e2e-forum\/rows\/[0-9a-f]{24}$/,
    )
    await a.getByRole('button', { name: 'Excluir canal' }).click()
    expect.soft((await del).status()).toBeLessThan(300)
    await expect.soft(channelBtn(page, name)).toHaveCount(0)
    await expect
      .soft(page.getByTestId('forum-delete-channel-dialog'))
      .toHaveCount(0)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropRows(api, FORUM_SLUG, created)
    await api.dispose()
  }
  // Negative (c): the "Editar/Excluir canal" buttons were nested in the channel <button> (invalid
  // HTML, React warning in the console); they became siblings, and the collector catches it if it comes back.
  expect.soft(errors.unexpected()).toEqual([])
})

test.describe('forum as registered', () => {
  test.use({ storageState: statePath('registered') })

  // covers: F-FORUM-013 F-FORUM-009
  test('VIEW-FORUM-01a registered: no "Adicionar canal"; a private channel it is not a member of does not show', async ({
    page,
    errors,
  }) => {
    const api = await master()
    const priv = channelName()
    const row = await createRow(api, FORUM_SLUG, {
      canal: priv,
      privacidade: ['privado'],
      membros: [seed().users['t-editor']],
    })
    try {
      await gotoTable(page, FORUM_SLUG, 'table-forum-view')
      await expect
        .soft(
          page
            .getByTestId('forum-sidebar')
            .getByRole('button', { name: 'Adicionar canal' }),
        )
        .toHaveCount(0)
      // The listing filters the private channel out for non-members (backend fa68644d7: before,
      // the payload carried channel, members and messages and only the screen drew a lock).
      await expect(page.getByTestId('forum-header')).toBeVisible({
        timeout: 30_000,
      })
      await expect
        .soft(
          page
            .getByTestId('forum-sidebar')
            .getByRole('button', { name: new RegExp(priv) }),
        )
        .toHaveCount(0)
      await expect
        .soft(page.getByTestId('forum-header'))
        .not.toContainText(priv)
    } finally {
      await page.goto('about:blank').catch(() => null)
      await dropRows(api, FORUM_SLUG, [row._id])
      await api.dispose()
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
})

// covers: F-FORUM-003 F-FORUM-004 F-FORUM-029 F-FORUM-030 F-FORUM-031 F-FORUM-032 F-FORUM-033 F-FORUM-034 F-FORUM-035
// covers: F-FORUM-036 F-FORUM-037 F-FORUM-039 F-FORUM-040 F-FORUM-041 F-FORUM-042 F-FORUM-043 F-FORUM-044 F-FORUM-047
// covers: F-FORUM-048 F-FORUM-049 F-FORUM-050 F-FORUM-052 F-FORUM-053 F-FORUM-054
test('VIEW-FORUM-02 form routes/_private/tables/$slug/-components/table-views/table-forum-view.tsx: messages, reply, attachments, edit, reactions, deletion', async ({
  page,
  errors,
  a11y,
}) => {
  test.setTimeout(240_000)
  const api = await master()
  const ch = await publicChannel(api)
  try {
    await gotoTable(page, FORUM_SLUG, 'table-forum-view')
    await selectChannel(page, ch.name)
    await expect
      .soft(page.getByRole('tab', { name: 'Mensagens' }))
      .toHaveAttribute('aria-selected', 'true')
    await expect
      .soft(
        page
          .getByTestId('forum-messages-list')
          .getByText('Nenhuma mensagem ainda.'),
      )
      .toBeVisible()

    // Empty -> warning.
    await page.getByTestId('forum-send-btn').click()
    await expect
      .soft(toast(page, 'warning', 'Escreva uma mensagem ou adicione um anexo'))
      .toBeVisible()

    // Enter does NOT send; "Enviar" sends (POST .../forum/messages); shows without F5.
    const writes = trackWrites(page)
    await composerEditor(page).click()
    await page.keyboard.type('Primeira mensagem E2E')
    await page.keyboard.press('Enter')
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(500)
    expect
      .soft(
        writes.filter((w) => /forum\/messages$/.test(w.path)),
        'Enter enviou a mensagem',
      )
      .toEqual([])
    const send = waitApi(page, 'POST', /\/forum\/messages$/)
    await page.getByTestId('forum-send-btn').click()
    const sent = await send
    expect(sent.status()).toBeLessThan(300)
    expect
      .soft(sent.request().postDataJSON())
      .toMatchObject({ attachments: [], replyTo: null })
    const list = page.getByTestId('forum-messages-list')
    await expect(list.getByText('Primeira mensagem E2E')).toBeVisible()
    await expect.soft(list.getByText('Master E2E').first()).toBeVisible()
    // Focus returns to the composer after sending.
    await expect.soft(composerEditor(page)).toBeFocused()
    await a11y('view-forum-mensagens')

    // Reply -> "Respondendo a" bar -> Cancel; then reply for real.
    await list.getByRole('button', { name: 'Responder' }).first().click()
    const composer = page.getByTestId('forum-composer')
    await expect.soft(composer.getByText(/Respondendo a/)).toBeVisible()
    await composer.getByRole('button', { name: 'Cancelar' }).click()
    await expect.soft(composer.getByText(/Respondendo a/)).toHaveCount(0)
    await list.getByRole('button', { name: 'Responder' }).first().click()
    await composerEditor(page).click()
    await page.keyboard.type('Resposta E2E')
    const reply = waitApi(page, 'POST', /\/forum\/messages$/)
    await page.getByTestId('forum-send-btn').click()
    expect
      .soft(
        typed<{ replyTo: string | null }>(
          (await reply).request().postDataJSON(),
        ).replyTo,
      )
      .toBeTruthy()
    await expect.soft(list.getByText(/Respondendo a Master E2E/)).toBeVisible()

    // Two attachments: chips with "Remover anexo"; send; Documentos tab lists both.
    const input = composer.locator('input[type="file"]').first()
    await input.setInputFiles([
      { name: 'doc-a.txt', mimeType: 'text/plain', buffer: Buffer.from('a') },
      { name: 'doc-b.txt', mimeType: 'text/plain', buffer: Buffer.from('b') },
    ])
    await expect(composer.getByText('doc-a.txt')).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .soft(composer.getByText('doc-b.txt'))
      .toBeVisible({ timeout: 30_000 })
    await expect
      .soft(page.getByTestId('forum-send-btn'))
      .toBeEnabled({ timeout: 30_000 })
    await expect
      .soft(composer.getByRole('button', { name: 'Remover anexo' }))
      .toHaveCount(2)
    const withFiles = waitApi(page, 'POST', /\/forum\/messages$/)
    await page.getByTestId('forum-send-btn').click()
    expect
      .soft(
        typed<{ attachments: Array<string> }>(
          (await withFiles).request().postDataJSON(),
        ).attachments,
      )
      .toHaveLength(2)
    await expect
      .soft(list.getByRole('button', { name: 'Baixar doc-a.txt' }))
      .toBeVisible()
    await page.getByRole('tab', { name: 'Documentos' }).click()
    const docs = page.locator('[data-slot="forum-documents"]')
    await expect.soft(docs.getByText('doc-a.txt')).toBeVisible()
    await expect
      .soft(docs.getByRole('button', { name: 'Baixar doc-b.txt' }))
      .toBeVisible()
    await page.getByRole('tab', { name: 'Mensagens' }).click()

    // Edit message -> "Salvar" -> PUT .../messages/:mid; "Cancelar" leaves editing.
    const firstMsg = list
      .locator('[data-message-id]')
      .filter({ hasText: 'Primeira mensagem E2E' })
      .first()
    await firstMsg.getByRole('button', { name: 'Editar mensagem' }).click()
    await expect.soft(page.getByTestId('forum-send-btn')).toHaveText('Salvar')
    await composer.getByRole('button', { name: 'Cancelar' }).last().click()
    await expect.soft(page.getByTestId('forum-send-btn')).toHaveText('Enviar')
    await firstMsg.getByRole('button', { name: 'Editar mensagem' }).click()
    await composerEditor(page).click()
    await page.keyboard.press('End')
    await page.keyboard.type(' editada')
    const upd = waitApi(page, 'PUT', /\/forum\/messages\/[^/]+$/)
    await page.getByTestId('forum-send-btn').click()
    expect.soft((await upd).status()).toBeLessThan(300)
    // `.first()`: the reply quote ("Respondendo a") repeats the message text.
    await expect
      .soft(list.getByText('Primeira mensagem E2E editada').first())
      .toBeVisible()

    // Reactions: the count only changes after the response; 👍 and ❤️ rewrite the channel (PUT rows/:id).
    const like = firstMsg.getByRole('button', { name: /^Curtir \(/ })
    const react = waitApi(
      page,
      'PUT',
      /\/tables\/e2e-forum\/rows\/[0-9a-f]{24}$/,
    )
    await like.click()
    expect.soft((await react).status()).toBeLessThan(300)
    await expect.soft(like).toHaveText(/👍\s*1/)
    const heart = firstMsg.getByRole('button', { name: /^Amei \(/ })
    const react2 = waitApi(
      page,
      'PUT',
      /\/tables\/e2e-forum\/rows\/[0-9a-f]{24}$/,
    )
    await heart.click()
    await react2
    await expect.soft(heart).toHaveText(/❤️\s*1/)

    // Composer beside / below: persisted in localStorage['lowcodejs:forum-composer:v1'].
    await page.getByRole('button', { name: 'Compositor ao lado' }).click()
    expect
      .soft(
        await page.evaluate(() =>
          localStorage.getItem('lowcodejs:forum-composer:v1'),
        ),
      )
      .toBe('side')
    await page.reload()
    await waitHydrated(page)
    await expect(page.getByTestId('table-forum-view')).toBeVisible({
      timeout: 30_000,
    })
    expect
      .soft(
        await page.evaluate(() =>
          localStorage.getItem('lowcodejs:forum-composer:v1'),
        ),
      )
      .toBe('side')
    await page.getByRole('button', { name: 'Compositor embaixo' }).click()
    expect
      .soft(
        await page.evaluate(() =>
          localStorage.getItem('lowcodejs:forum-composer:v1'),
        ),
      )
      .toBe('bottom')
    await selectChannel(page, ch.name)

    // (d) Delete error -> "Erro ao excluir mensagem" and the alert stays open.
    const msg = page
      .getByTestId('forum-messages-list')
      .locator('[data-message-id]')
      .filter({ hasText: 'Resposta E2E' })
    errors.allow({ kind: 'http', status: 500 })
    errors.allow({ kind: 'toast-error', text: /Erro ao excluir mensagem/ })
    await force500(page, /\/forum\/messages\/[^/]+$/, 'DELETE')
    await msg.getByRole('button', { name: 'Excluir mensagem' }).click()
    const a0 = alertDialog(page, 'Excluir esta mensagem?')
    await a0.getByRole('button', { name: 'Excluir mensagem' }).click()
    await expect
      .soft(toast(page, 'error', 'Erro ao excluir mensagem'))
      .toBeVisible()
    await expect.soft(a0).toBeVisible()
    await a0.getByRole('button', { name: 'Cancelar' }).click()
    // `force500` registers the route with a predicate, and `unroute(regex)` does not match it: the
    // forced 500 stayed active and the real DELETE below also came back 500.
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    // Delete message: AlertDialog -> DELETE -> disappears without F5.
    const openDel = async (): Promise<void> => {
      await msg.getByRole('button', { name: 'Excluir mensagem' }).click()
    }
    const a = await exerciseAlertDialog(
      page,
      openDel,
      'Excluir esta mensagem?',
      { leaveOpen: true },
    )
    await expect
      .soft(
        a.getByText(
          'A mensagem sai do canal para todo mundo. Essa ação não pode ser desfeita.',
        ),
      )
      .toBeVisible()
    const del = waitApi(page, 'DELETE', /\/forum\/messages\/[^/]+$/)
    await a.getByRole('button', { name: 'Excluir mensagem' }).click()
    expect.soft((await del).status()).toBeLessThan(300)
    await expect.soft(msg).toHaveCount(0)

    // Polling: every 5 s fetches the active channel and the list (no socket).
    const polls: Array<string> = []
    page.on('request', (r) => {
      if (r.method() === 'GET' && /\/tables\/e2e-forum\/rows\//.test(r.url()))
        polls.push(r.url())
    })
    // Anchor: the polling requests themselves (one round every 5 s), polled up to two rounds.
    await expect
      .configure({ soft: true })
      .poll(() => polls.some((u) => /rows\/[0-9a-f]{24}$/.test(u)), {
        message: 'sem polling do canal ativo',
        timeout: 12_000,
      })
      .toBe(true)
    await expect
      .configure({ soft: true })
      .poll(() => polls.some((u) => /rows\/paginated/.test(u)), {
        message: 'sem polling da lista de canais',
        timeout: 12_000,
      })
      .toBe(true)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropRows(api, FORUM_SLUG, [ch._id])
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FORUM-042
test('VIEW-FORUM-02a a reaction rewrites the whole array: another user message between two polls must not vanish', async ({
  page,
  errors,
}) => {
  const api = await master()
  const reg = await apiAsActor('registered')
  const ch = await publicChannel(api)
  try {
    await postMessage(api, FORUM_SLUG, ch._id, 'Mensagem base do master')
    await gotoTable(page, FORUM_SLUG, 'table-forum-view')
    await selectChannel(page, ch.name)
    const list = page.getByTestId('forum-messages-list')
    await expect(list.getByText('Mensagem base do master')).toBeVisible()
    // B (registered) sends right before A reacts, within the 5 s polling window.
    await postMessage(reg, FORUM_SLUG, ch._id, 'Mensagem do registered no meio')
    const put = waitApi(page, 'PUT', /\/tables\/e2e-forum\/rows\/[0-9a-f]{24}$/)
    await list
      .locator('[data-message-id]')
      .first()
      .getByRole('button', { name: /^Curtir \(/ })
      .click()
    await put
    const row = await ok<{ mensagens: Array<{ texto: string }> }>(
      await api.get(`/tables/${FORUM_SLUG}/rows/${ch._id}`),
    )
    const texts = (row.mensagens ?? []).map((m) => m.texto).join(' | ')
    expect
      .soft(
        texts,
        'a reacao regravou o canal e apagou a mensagem enviada por outro usuario (table-forum-view.tsx:1259-1289)',
      )
      .toContain('Mensagem do registered no meio')
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropRows(api, FORUM_SLUG, [ch._id])
    await reg.dispose()
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FORUM-007
test('VIEW-FORUM-03 focus: the composer gets focus on open and when switching channel/replying', async ({
  page,
  errors,
}) => {
  const api = await master()
  const a = await publicChannel(api)
  const b = await publicChannel(api)
  try {
    await postMessage(api, FORUM_SLUG, b._id, 'Mensagem para responder')
    await gotoTable(page, FORUM_SLUG, 'table-forum-view')
    // Current behavior: autofocus on open (the previous script asked for the opposite) — recorded.
    await expect
      .soft(composerEditor(page), 'compositor sem foco ao abrir a tela')
      .toBeFocused({ timeout: 5000 })
    await selectChannel(page, a.name)
    await expect
      .soft(composerEditor(page), 'trocar de canal nao devolveu o foco')
      .toBeFocused()
    await selectChannel(page, b.name)
    await page
      .getByTestId('forum-messages-list')
      .getByRole('button', { name: 'Responder' })
      .first()
      .click()
    await expect
      .soft(composerEditor(page), 'Responder nao levou o foco ao compositor')
      .toBeFocused()
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropRows(api, FORUM_SLUG, [a._id, b._id])
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FORUM-006 F-FORUM-014 F-FORUM-038 F-FORUM-045 F-FORUM-046
test('VIEW-FORUM-04 mention: registered reads through the bell/deep link, "Mencionado" jumps; reading on one table does not mark the other', async ({
  browser,
  page,
  errors,
}) => {
  test.setTimeout(240_000)
  const api = await master()
  const other = await cloneTemplate(api, 'FORUM_TEMPLATE', 'E2E VF', 'FORUM')
  const ch = await publicChannel(api)
  const ch2 = await publicChannel(api, other.slug)
  const reg = seed().users.registered
  try {
    // The copy table must let registered see it (open preset).
    const t = await ok<Record<string, unknown>>(
      await api.get(`/tables/${FORUM_SLUG}`),
    )
    await putTable(api, other.slug, { permissions: t.permissions })

    // Master mentions @registered through the screen (composer with the mention popup).
    await gotoTable(page, FORUM_SLUG, 'table-forum-view')
    await selectChannel(page, ch.name)
    await composerEditor(page).click()
    await page.keyboard.type('Oi @Regis')
    await page
      .getByTestId('mention-list-item')
      .filter({ hasText: 'Registered E2E' })
      .first()
      .click()
    const send = waitApi(page, 'POST', /\/forum\/messages$/)
    await page.getByTestId('forum-send-btn').click()
    const sent = await send
    expect
      .soft(
        typed<{ mentions: Array<string> }>(sent.request().postDataJSON())
          .mentions,
      )
      .toContain(reg)
    await expect
      .soft(
        page
          .getByTestId('forum-messages-list')
          .getByText('@Registered E2E')
          .first(),
      )
      .toBeVisible()
    // Mention on the second forum table (through the API, same contract).
    await postMessage(api, other.slug, ch2._id, 'Mencao na outra tabela', [reg])
    // Several mentions on the first one for the badge.
    await postMessage(api, FORUM_SLUG, ch._id, 'Segunda mencao', [reg])

    // Registered, in another context.
    const ctx = await browser.newContext({
      storageState: statePath('registered'),
    })
    const rp = await ctx.newPage()
    try {
      await rp.goto(`/tables/${FORUM_SLUG}`)
      await waitHydrated(rp)
      await expect(rp.getByTestId('table-forum-view')).toBeVisible({
        timeout: 30_000,
      })
      const item = rp
        .getByTestId('forum-sidebar')
        .getByRole('button', { name: new RegExp(ch.name) })
      // Badge = span with just the number; the channel name (uniq) has digits too.
      const badge = (btn: typeof item): Locator => btn.getByText(/^(\d+|99\+)$/)
      await expect
        .soft(badge(item), 'badge de mencao nao lida no canal')
        .toBeVisible()
      // Bell -> mention notification -> ?channelId=&messageId= deep link.
      await rp.getByRole('button', { name: BELL_NAME }).click()
      // Notification with a route action is a link (NotificationTarget), not a button.
      const notif = rp.getByRole('link', { name: /mencionado/i }).first()
      await expect(notif).toBeVisible({ timeout: 15_000 })
      await notif.click()
      await expect.soft(rp).toHaveURL(/channelId=.*messageId=/)
      await expect(rp.getByTestId('forum-header')).toContainText(ch.name, {
        timeout: 30_000,
      })
      // The deep link scrolls to the message, and the mention is read when the
      // message shows on screen (`IntersectionObserver` in
      // `forum-messages-list.tsx`): the PUT mention-read is the anchor. The
      // "Mencionado" button only exists until then, so clicking it raced with
      // the read and failed now and then (TASKS 20.39).
      const read = rp
        .waitForResponse(
          (r) =>
            /mention-read$/.test(r.url()) && r.request().method() === 'PUT',
          { timeout: 20_000 },
        )
        .catch(() => null)
      expect
        .soft(await read, 'ler a mencao nao chamou mention-read')
        .not.toBeNull()
      await expect
        .soft(badge(item), 'badge nao zerou depois de ler')
        .toHaveCount(0, { timeout: 15_000 })
      // Isolation: the other table mention stays unread.
      const otherRow = await ok<{
        mensagens: Array<{
          texto: string
          'mencoes-visualizadas'?: Array<unknown>
        }>
      }>(await api.get(`/tables/${other.slug}/rows/${ch2._id}`))
      const seen = otherRow.mensagens?.[0]?.['mencoes-visualizadas'] ?? []
      expect
        .soft(JSON.stringify(seen), 'ler numa tabela marcou a mencao da outra')
        .not.toContain(reg)
      await rp.goto(`/tables/${other.slug}`)
      await waitHydrated(rp)
      await expect(rp.getByTestId('table-forum-view')).toBeVisible({
        timeout: 30_000,
      })
      await expect
        .soft(
          badge(
            rp
              .getByTestId('forum-sidebar')
              .getByRole('button', { name: new RegExp(ch2.name) }),
          ),
        )
        .toBeVisible()
    } finally {
      await page.goto('about:blank').catch(() => null)
      await ctx.close()
    }
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropRows(api, FORUM_SLUG, [ch._id])
    await dropTable(api, other.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-FORUM-019
test('VIEW-FORUM-01b empty forum and style switch Forum -> List -> Forum (same URL, F5)', async ({
  page,
  errors,
}) => {
  const api = await master()
  const t = await cloneTemplate(api, 'FORUM_TEMPLATE', 'E2E VF', 'FORUM')
  try {
    // The forum template is born with a "Canal inicial" (forum-template.ts); for the empty
    // state it is removed before opening the screen.
    await dropRows(
      api,
      t.slug,
      (await listRows(api, t.slug)).data.map((r) => r._id),
    )
    await gotoTable(page, t.slug, 'table-forum-view')
    await expect
      .soft(
        page
          .getByTestId('forum-sidebar')
          .getByText(
            'Nenhum canal criado. Use "Adicionar canal" para criar o primeiro.',
          ),
      )
      .toBeVisible()
    await expect
      .soft(page.getByText('Selecione um canal para ver as mensagens.'))
      .toBeVisible()
    await page
      .getByRole('tab', { name: 'Documentos' })
      .click()
      .catch(() => null)
    await roundTripStyle(
      page,
      t.slug,
      { label: 'Fórum', style: 'FORUM' },
      { label: 'Lista', style: 'LIST' },
    )
    expect.soft((await listRows(api, t.slug)).meta.total).toBe(0)
  } finally {
    await page.goto('about:blank').catch(() => null)
    await dropTable(api, t.slug)
    await api.dispose()
  }
  expect.soft(errors.unexpected()).toEqual([])
})
