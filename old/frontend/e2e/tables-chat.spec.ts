import { statePath } from './support/actors'
import { archiveWorkspace, createTempWorkspace } from './support/admin'
import { apiAsActor, ok } from './support/api'
import { waitHydrated } from './support/auth'
import { allowShellDups, exerciseDialogClose } from './support/base-ui'
import { files } from './support/files'
import { allowSessionSwitchNoise, setWorkspaceCookie } from './support/session'
import { closeChat } from './support/tables'
import { expect, test } from './support/test'

// Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
// findings measured in tests/cross; here they are noise for the test measuring its own flow.
test.beforeEach(({ errors }) => {
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * AI assistant on the tables list (MAP 5.9/5.10; `R/-components/chat/*`,
 * `hooks/use-chat-socket.ts`). Depends on an external resource: configured OpenAI key, `mcp`
 * service (`ai` profile) running and `AI_ASSISTANT_ENABLED` on in the Setting. Without that: blocked.
 * Run with `E2E_AI=1` when the environment has the assistant.
 */
test.use({ storageState: statePath('master') })

// covers: F-CHAT-002 F-CHAT-003 F-CHAT-004 F-CHAT-006 F-CHAT-007 F-CHAT-008 F-CHAT-009 F-CHAT-010 F-CHAT-011
// covers: F-CHAT-012 F-CHAT-013 F-CHAT-014 F-CHAT-015 F-CHAT-018 F-CHAT-019 F-CHAT-020 F-CHAT-021 F-CHAT-022
test('TBL-05f AI assistant: open the panel, chat, attach, clear and close', async ({
  page,
  errors,
}) => {
  test.skip(
    !process.env.E2E_AI,
    'sem Assistente IA (OpenAI + servico mcp): recurso externo (TASKS 4.5)',
  )
  await page.goto('/tables')
  await waitHydrated(page)
  const trigger = page.getByRole('button', { name: 'Assistente', exact: true })
  await expect(trigger).toBeVisible({ timeout: 30_000 })
  await trigger.click()
  const panel = page.getByTestId('chat-panel')
  await expect(panel).toBeVisible()
  await expect(
    panel.getByRole('heading', { name: 'Assistente IA' }),
  ).toBeVisible()
  await expect
    .soft(panel.getByText(/Conectando\.\.\./))
    .toBeHidden({ timeout: 30_000 })
  await expect
    .soft(panel.getByText(/Sou o assistente do LowCodeJS/))
    .toBeVisible()
  // Panel persistence (localStorage) survives F5.
  await page.reload()
  await waitHydrated(page)
  await expect.soft(page.getByTestId('chat-panel')).toBeVisible()

  const input = page.getByTestId('chat-input')
  await expect(page.getByTestId('chat-send-btn')).toBeDisabled()
  await input.fill('Liste as tabelas')
  await input.press('Enter')
  await expect.soft(input).toHaveValue('')
  await expect
    .soft(page.getByTestId('chat-message').first())
    .toContainText('Liste as tabelas')
  await expect
    .soft(
      page
        .getByText('Pensando…')
        .or(page.getByText(/Usando ferramenta/))
        .first(),
    )
    .toBeVisible()
  await expect(page.getByTestId('chat-message').nth(1)).toBeVisible({
    timeout: 90_000,
  })

  // Attachment (image) -> POST /chat/upload.
  const up = page.waitForResponse((r) => r.url().includes('/chat/upload'))
  await page
    .locator('input[type="file"][accept*="image/png"]')
    .setInputFiles(files.png())
  expect.soft((await up).status()).toBeLessThan(300)
  await expect.soft(page.getByText(/Imagem: pequeno\.png/)).toBeVisible()

  await page.getByTitle('Limpar histórico').click()
  await expect.soft(page.getByTestId('chat-message')).toHaveCount(0)
  await page.getByRole('button', { name: 'Fechar chat' }).click()
  await expect.soft(page.getByTestId('chat-panel')).toBeHidden()
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-CHAT-005 F-CHAT-016 F-CHAT-017
test('TBL-05g AI assistant on mobile (Sheet) and fatal error with "Tentar novamente"', async ({
  page,
  errors,
}) => {
  test.skip(
    !process.env.E2E_AI,
    'sem Assistente IA (OpenAI + servico mcp): recurso externo (TASKS 4.5)',
  )
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/tables')
  await waitHydrated(page)
  // Below `sm` the Assistant sits behind the action bar "Mais" (T2.5).
  await page.getByTestId('list-shell-more-btn').click()
  await page.getByRole('button', { name: 'Assistente', exact: true }).click()
  const sheet = page.getByTestId('chat-sidebar')
  await expect(sheet).toBeVisible()
  await page.keyboard.press('Escape')
  await expect.soft(sheet).toBeHidden()
  // Fatal error: invalid session on the socket.
  await page.context().clearCookies({ name: 'accessToken' })
  await page.getByRole('button', { name: 'Assistente', exact: true }).click()
  await expect
    .soft(
      page
        .getByRole('button', { name: 'Tentar novamente' })
        .or(page.getByText('Renovando a sessão…'))
        .first(),
    )
    .toBeVisible({ timeout: 30_000 })
  expect.soft(errors.unexpected()).toEqual([])
})

// Rule 0.12 for the "Assistente IA" Sheet (only exists on mobile, chat-trigger.tsx:41-67). Without an OpenAI key:
// enables AI only in a disposable workspace; the possible action without a provider is "Tentar novamente" (reconnects).
// covers: F-CHAT-005
test('TBL-05h "Assistente IA" Sheet: Fechar, Esc and outside click close; "Tentar novamente" reconnects', async ({
  page,
  context,
  errors,
}) => {
  test.setTimeout(180_000)
  errors.allow({ kind: 'console', text: /socket|WebSocket|AI_NOT_CONFIGURED/i })
  const M = await apiAsActor('master')
  const ws = await createTempWorkspace(M, 'e2e-tchat')
  const W = await apiAsActor('master', ws.slug)
  try {
    await ok(await W.put('/setting', { data: { AI_ASSISTANT_ENABLED: true } }))
    await setWorkspaceCookie(context, ws.slug)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/tables')
    await waitHydrated(page)
    // Below `sm` the Assistant sits behind the action bar "Mais" (T2.5).
    await page.getByTestId('list-shell-more-btn').click()
    const trigger = page.getByRole('button', {
      name: 'Assistente',
      exact: true,
    })
    await expect(trigger).toBeVisible({ timeout: 30_000 })
    // The Sheet no longer has the X (showCloseButton={false}, chat-trigger.tsx): it sat on top of the
    // panel "Fechar chat", which is the close button.
    await exerciseDialogClose(page, () => trigger.click(), 'Assistente IA', {
      cancel: /^Fechar chat$/,
    })
    await trigger.click()
    const sheet = page.getByRole('dialog', { name: 'Assistente IA' })
    await expect(sheet).toBeVisible()
    const retry = sheet.getByRole('button', { name: 'Tentar novamente' })
    await expect(
      retry,
      'sem chave: AI_NOT_CONFIGURED com "Tentar novamente"',
    ).toBeVisible({ timeout: 30_000 })
    await retry.click()
    await expect
      .soft(
        sheet
          .getByText(/Conectando\.\.\.|Reconectando\.\.\./)
          .or(retry)
          .first(),
      )
      .toBeVisible({ timeout: 15_000 })
    await expect.soft(sheet, 'reconectar nao fecha o sheet').toBeVisible()
    // The Sheet X (sheet-close, "Fechar") sits on top of the panel "Fechar chat" and intercepts the click.
    const fecharChat = sheet.getByRole('button', { name: 'Fechar chat' })
    const onTop = await fecharChat.evaluate((el) => {
      const r = el.getBoundingClientRect()
      const hit = document.elementFromPoint(
        r.x + r.width / 2,
        r.y + r.height / 2,
      )
      return !!hit && el.contains(hit)
    })
    expect
      .soft(
        onTop,
        '"Fechar chat" coberto pelo X do Sheet (chat-trigger.tsx SheetContent + chat-panel.tsx:167-176): clique nao chega',
      )
      .toBe(true)
    await closeChat(page, fecharChat, onTop)
    await expect.soft(sheet).toBeHidden()
  } finally {
    // Leaves the page before archiving the workspace (otherwise the list refetch gives 404 "Workspace não encontrado").
    await page.goto('about:blank').catch(() => null)
    await page.setViewportSize({ width: 1440, height: 900 })
    await W.put('/setting', { data: { AI_ASSISTANT_ENABLED: false } }).catch(
      () => null,
    )
    await W.dispose()
    await archiveWorkspace(M, ws._id)
    await M.dispose()
    await setWorkspaceCookie(context, 'ambiente-e2e')
  }
  expect.soft(errors.unexpected()).toEqual([])
})
