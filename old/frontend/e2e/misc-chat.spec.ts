import type { APIRequestContext } from '@playwright/test'

import { statePath } from './support/actors'
import { archiveWorkspace, createTempWorkspace } from './support/admin'
import type { WorkspaceDoc } from './support/admin'
import { apiAsActor, createField, createTable, ok } from './support/api'
import { waitHydrated } from './support/auth'
import { allowShellDups, clickIfVisible } from './support/base-ui'
import { uniq } from './support/env'
import { allowSessionSwitchNoise, setWorkspaceCookie } from './support/session'
import { trackSocketConnects } from './support/sockets'
import { annotateWhen, expect, test } from './support/test'

// Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
// findings measured in tests/cross; here they are noise for the test measuring its own flow.
test.beforeEach(({ errors }) => {
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * AI assistant (docs/USER-FLOWS.md 2.18 CHAT-*, MAP 13.10 F-SOCK chat, 13.11 F-STORE-004/005,
 * 14.4 F-PERM-067/095). The Setting is per workspace: AI is enabled ONLY in a disposable workspace
 * (archived at the end), never in the other flows' workspace. Without an OpenAI key what is tested is the
 * "unavailable" state (`AI_NOT_CONFIGURED` error with "Tentar novamente").
 */
test.use({ storageState: statePath('master') })

let ws: WorkspaceDoc
let W: APIRequestContext
let tableSlug: string

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  const master = await apiAsActor('master')
  ws = await createTempWorkspace(master, 'e2e-chat')
  await master.dispose()
  W = await apiAsActor('master', ws.slug)
  const t = await createTable(W, uniq('Chat E2E ').slice(0, 40))
  await createField(W, t.slug, {
    name: 'Titulo',
    type: 'TEXT_SHORT',
    permissions: {
      list: { kind: 'PUBLIC', group: null },
      form: { kind: 'PUBLIC', group: null },
      detail: { kind: 'PUBLIC', group: null },
    },
  })
  tableSlug = t.slug
})

test.afterAll(async () => {
  await W.put('/setting', { data: { AI_ASSISTANT_ENABLED: false } }).catch(
    () => null,
  )
  await W.dispose()
  const master = await apiAsActor('master')
  await archiveWorkspace(master, ws._id)
  await master.dispose()
})

// covers: F-PERM-010 F-PERM-067 F-PERM-095 F-SOCK-005 F-SOCK-009 F-STORE-005 F-SSR-002 F-SSR-004
test('CHAT-01 availability: AI off without button; on with MANAGE_CHAT shows the button; socket only with the panel open', async ({
  page,
  context,
  errors,
}) => {
  test.setTimeout(180_000)
  const sockets = trackSocketConnects(page)

  // AI off (default workspace): no button on the list nor inside the table.
  await page.goto('/tables')
  await waitHydrated(page)
  await expect(page.getByTestId('tables-page')).toBeVisible({ timeout: 30_000 })
  await expect
    .soft(
      page.getByRole('button', { name: 'Assistente', exact: true }),
      'IA desligada: sem botao na lista',
    )
    .toHaveCount(0)
  await expect
    .soft(page.getByTestId('chat-sidebar'), 'IA desligada: sem painel')
    .toHaveCount(0)
  await page.goto('/tables/e2e-alvo')
  await waitHydrated(page)
  await expect(page.getByTestId('table-detail-page')).toBeVisible({
    timeout: 30_000,
  })
  await expect
    .soft(
      page.getByRole('button', { name: 'Assistente', exact: true }),
      'IA desligada: sem botao na tabela',
    )
    .toHaveCount(0)
  expect.soft(sockets.root(), 'IA desligada: nenhum socket de chat').toBe(0)

  // Enables AI only in the disposable workspace.
  await ok(await W.put('/setting', { data: { AI_ASSISTANT_ENABLED: true } }))
  await setWorkspaceCookie(context, ws.slug)
  // The root loader (staleTime Infinity) reads the Setting on SSR: the change only shows after F5.
  await page.goto('/tables')
  await waitHydrated(page)
  await expect(page.getByTestId('tables-page')).toBeVisible({ timeout: 30_000 })
  const trigger = page.getByRole('button', { name: 'Assistente', exact: true })
  await expect(trigger, 'IA ligada + MANAGE_CHAT (master): botao').toBeVisible({
    timeout: 20_000,
  })
  await expect.soft(trigger).toContainText('Assistente')
  await page.evaluate(() =>
    localStorage.removeItem('lowcodejs:chat-sidebar:v1'),
  )
  await page.reload()
  await waitHydrated(page)
  await expect(
    page.getByRole('button', { name: 'Assistente', exact: true }),
  ).toBeVisible({
    timeout: 20_000,
  })
  // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
  await page.waitForTimeout(2500)
  const closedConnects = sockets.root()
  annotateWhen(closedConnects > 0, {
    type: 'achado-baixa',
    description: `CHAT-01: com o painel FECHADO o socket do chat conecta (${closedConnects} CONNECT no namespace raiz) — o painel monta com largura 0 (chat-sidebar.tsx).`,
  })

  // Opens: "Conectando…" and, without a key, a fatal error with "Tentar novamente".
  await page.getByRole('button', { name: 'Assistente', exact: true }).click()
  const panel = page.getByTestId('chat-panel')
  await expect(panel).toBeVisible()
  await expect
    .soft(
      panel
        .getByText(/Conectando\.\.\.|Reconectando\.\.\./)
        .or(panel.getByRole('button', { name: 'Tentar novamente' }))
        .first(),
    )
    .toBeVisible({ timeout: 15_000 })
  await expect
    .poll(() => sockets.root(), {
      timeout: 20_000,
      message: 'abrir o painel conecta o socket do chat',
    })
    .toBeGreaterThan(0)
  const retry = panel.getByRole('button', { name: 'Tentar novamente' })
  await expect
    .soft(retry, 'sem chave: AI_NOT_CONFIGURED com "Tentar novamente"')
    .toBeVisible({ timeout: 30_000 })
  const errorFrame = sockets.frames.find(
    (f) => f.startsWith('<42') && f.includes('"error"'),
  )
  test.info().annotations.push({
    type: 'socket',
    description: `frame de erro do chat: ${errorFrame?.slice(0, 200) ?? '(nenhum)'}`,
  })
  expect
    .soft(errorFrame ?? '', 'erro do servidor e AI_NOT_CONFIGURED')
    .toMatch(/AI_NOT_CONFIGURED|configurad/i)
  // In the error state the input stays enabled (media, chat-panel.tsx:54).
  const input = page.getByTestId('chat-input')
  annotateWhen(await input.isEnabled(), {
    type: 'achado-media',
    description:
      'CHAT-02 neg.: no estado de erro (sem chave) o chat-input continua habilitado; a mensagem ficaria sem resposta.',
  })
  const before = sockets.root()
  // "Tentar novamente" was already measured above (soft); if missing, reconnecting fails here too.
  await clickIfVisible(retry)
  await expect
    .configure({ soft: true })
    .poll(() => sockets.root(), {
      timeout: 20_000,
      message: '"Tentar novamente" reconecta',
    })
    .toBeGreaterThan(before)
  // The panel stays open after F5 (localStorage lowcodejs:chat-sidebar:v1).
  expect
    .soft(
      await page.evaluate(() =>
        localStorage.getItem('lowcodejs:chat-sidebar:v1'),
      ),
    )
    .toBe('true')
  await page.reload()
  await waitHydrated(page)
  await expect
    .soft(page.getByTestId('chat-panel'))
    .toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Fechar chat' }).click()
  expect
    .soft(
      await page.evaluate(() =>
        localStorage.getItem('lowcodejs:chat-sidebar:v1'),
      ),
    )
    .toBe('false')

  // Inside a table the button shows too.
  await page.goto(`/tables/${tableSlug}`)
  await waitHydrated(page)
  await expect(page.getByTestId('table-detail-page')).toBeVisible({
    timeout: 30_000,
  })
  await expect
    .soft(
      page.getByRole('button', { name: 'Assistente', exact: true }),
      'IA ligada: botao dentro da tabela',
    )
    .toBeVisible()

  test.info().annotations.push({
    type: 'bloqueado',
    description:
      'CHAT-01 "ligada e usuario sem MANAGE_CHAT": todo grupo de sistema tem MANAGE_CHAT e grupo de sistema nao e editavel (403 SYSTEM_GROUP_PROTECTED); nao ha conta sem a capacidade.',
  })
  errors.allow({
    kind: 'console',
    text: /socket|websocket|AI_NOT_CONFIGURED|assistente/i,
  })
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-SOCK-006 F-SOCK-007 F-SOCK-008 F-SOCK-010 F-SOCK-011 F-SOCK-012 F-SOCK-013 F-SOCK-014 F-SOCK-015
// covers: F-SOCK-016 F-SOCK-017 F-SOCK-018 F-STORE-004 F-KEY-005 F-HTTP-028
test('CHAT-02 conversation with a valid key: message, tools, attachment, history per workspace, clear', async ({
  page,
  context,
  errors,
}) => {
  test.skip(!process.env.E2E_OPENAI_KEY, 'sem chave OpenAI (TASKS 4.5)')
  test.setTimeout(240_000)
  await ok(
    await W.put('/setting', {
      data: {
        AI_ASSISTANT_ENABLED: true,
        CHAT_HISTORY_ENABLED: true,
        OPENAI_API_KEY: process.env.E2E_OPENAI_KEY,
      },
    }),
  )
  await setWorkspaceCookie(context, ws.slug)
  await page.goto('/tables')
  await waitHydrated(page)
  await page.getByRole('button', { name: 'Assistente', exact: true }).click()
  const panel = page.getByTestId('chat-panel')
  await expect(panel.getByText(/Sou o assistente do LowCodeJS/)).toBeVisible({
    timeout: 60_000,
  })
  const input = page.getByTestId('chat-input')
  await expect(page.getByTestId('chat-send-btn')).toHaveAttribute(
    'aria-label',
    'Enviar mensagem',
  )
  // Shift+Enter breaks the line; Enter sends.
  await input.fill('Liste as tabelas')
  await input.press('Shift+Enter')
  await input.type('deste ambiente')
  expect.soft(await input.inputValue()).toContain('\n')
  await input.press('Enter')
  await expect.soft(input).toHaveValue('')
  await expect
    .soft(
      panel
        .getByText('Pensando…')
        .or(panel.getByText(/Usando ferramenta/))
        .first(),
    )
    .toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('chat-message').nth(1)).toBeVisible({
    timeout: 120_000,
  })
  await expect
    .soft(page.getByTestId('chat-message').nth(1))
    .toContainText(tableSlug.split('-')[0] ?? '')
  // History saved per workspace.
  const keys = await page.evaluate(() =>
    Object.keys(localStorage).filter((k) =>
      k.startsWith('lowcodejs:chat-history:v1'),
    ),
  )
  expect
    .soft(
      keys.some((k) => k === `lowcodejs:chat-history:v1:${ws._id}`),
      'historico salvo em lowcodejs:chat-history:v1:<ws>',
    )
    .toBe(true)
  // Switching workspace clears the displayed history.
  await setWorkspaceCookie(context, 'ambiente-e2e')
  await page.goto('/tables')
  await waitHydrated(page)
  await expect
    .soft(
      page.getByTestId('chat-message'),
      'trocar de ambiente nao vaza historico (alta)',
    )
    .toHaveCount(0)
  await setWorkspaceCookie(context, ws.slug)
  await page.goto('/tables')
  await waitHydrated(page)
  await page.getByTitle('Limpar histórico').click()
  await expect.soft(page.getByTestId('chat-message')).toHaveCount(0)
  expect
    .soft(
      await page.evaluate(
        (k) => localStorage.getItem(k),
        `lowcodejs:chat-history:v1:${ws._id}`,
      ),
    )
    .toBeNull()
  expect.soft(errors.unexpected()).toEqual([])
})
