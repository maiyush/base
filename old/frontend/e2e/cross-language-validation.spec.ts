import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { Locator, Page } from '@playwright/test'

import { ANON, statePath } from './support/actors'
import { master } from './support/api'
import { waitHydrated } from './support/auth'
import { choose, expectScreenSettled, waitApi } from './support/base-ui'
import { resetRateLimit } from './support/env'
import { files } from './support/files'
import { UNREACHABLE, englishOn, mapGaps, msg } from './support/i18n'
import {
  allowEditorNoise,
  openRichEdit,
  richRow,
  richTable,
  toolbarButton,
} from './support/rich-editor'
import { allowRowNoise, drop, scratch } from './support/rows'
import { allowAnon } from './support/session'
import { annotateWhen, expect, test } from './support/test'

/**
 * X-09 (docs/USER-FLOWS.md section 3; MAP 13.15 and 13.16): English texts on the screens, dates/sizes
 * in pt-BR format, and the validation messages — from the static forms (VineJS + PT-BR
 * provider), from the record dynamic validation (`buildFieldValidator`) and the message catalog.
 */

const FRONT = join(import.meta.dirname, '..')
const SHARED = join(import.meta.dirname, '..', '..', 'shared')
const MAPA = join(import.meta.dirname, '..', '..', 'docs', 'TEST-PLAN.md')

test.describe('X-09 language (master)', () => {
  test.use({ storageState: statePath('master') })

  // covers: F-IDIOMA-001 F-IDIOMA-002 F-IDIOMA-003 F-IDIOMA-004 F-IDIOMA-005 F-IDIOMA-006
  test('X-09 English texts, lang pt-br and dates/sizes in pt-BR format on the visited screens', async ({
    page,
    errors,
  }) => {
    test.setTimeout(240_000)
    allowRowNoise(errors)
    const screens = [
      '/tables',
      '/tables/e2e-todos-campos',
      '/users',
      '/menus',
      '/settings',
      '/profile',
      '/notifications',
      '/logs',
      '/workspaces',
      '/extensions',
      '/tools',
    ]
    const english: Array<{ where: string; words: Array<string> }> = []
    for (const path of screens) {
      await page.goto(path)
      await waitHydrated(page)
      await expectScreenSettled(page, path)
      expect
        .soft(
          await page.evaluate(() => document.documentElement.lang),
          `lang em ${path}`,
        )
        .toBe('pt-BR') // <html lang> is getLocale() since 1db5214b9 (canonical BCP 47 spelling)
      english.push({ where: path, words: await englishOn(page) })
    }
    // Record detail with date and file.
    await page.goto('/tables/e2e-todos-campos')
    await waitHydrated(page)
    await expect(page.getByTestId('table-list-view')).toBeVisible({
      timeout: 30_000,
    })
    const listText = await page.getByTestId('table-list-view').innerText()
    expect
      .soft(listText, 'datas do campo em dd/MM/yyyy')
      .toMatch(/\b\d{2}\/\d{2}\/\d{4}\b/)
    expect
      .soft(listText, 'sem data ISO crua na lista')
      .not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:/)
    // Notification relative dates ("agora", "ha Nmin/h/d") or pt-BR.
    await page.goto('/notifications')
    await waitHydrated(page)
    const notif = await page.locator('body').innerText()
    english.push({
      where: '/notifications (tempo relativo)',
      words: notif.match(/\b(ago|minutes?|hours?|days?)\b/g) ?? [],
    })
    // The Setting language is only saved (does not change the UI): lang stays pt-br.
    await page.goto('/settings')
    await waitHydrated(page)
    await expect.soft(page.getByText(/Idioma/).first()).toBeVisible()
    const byScreen = english
      .filter((e) => e.words.length > 0)
      .map((e) => `${e.where}: ${e.words.join(', ')}`)
    await test.info().attach('x09-ingles.txt', {
      body: byScreen.join('\n') || '(nenhum)',
      contentType: 'text/plain',
    })
    annotateWhen(byScreen.length > 0, {
      type: 'achado-baixa',
      description: `X-09 textos em ingles: ${byScreen.join(' | ')}`,
    })
    expect.soft(errors.unexpected()).toEqual([])
  })
})

// ------------------------------------------------------------------ static forms (anonymous)

test.describe('X-09 validation: authentication forms', () => {
  test.use({ storageState: ANON })

  // covers: F-VAL-001 F-VAL-002 F-VAL-004 F-VAL-007 F-VAL-019 F-VAL-028 F-VAL-053 F-VAL-054 F-VAL-058 F-VAL-097
  // covers: F-VAL-098 F-VAL-099 F-VAL-100 F-VAL-101 F-VAL-102 F-ACESS-002
  test('X-09a PT-BR messages of the sign-in, sign-up, password recovery and code forms', async ({
    page,
    errors,
  }) => {
    allowAnon(errors)
    resetRateLimit()
    // Sign-in: empty -> required (''→null); invalid email; 254 cap.
    await page.goto('/')
    await waitHydrated(page)
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect.soft(msg(page, 'Informe o email')).toBeVisible()
    await expect.soft(msg(page, 'Informe a senha')).toBeVisible()
    await expect
      .soft(
        page.locator('[data-slot="field-error"][role="alert"]').first(),
        'erro de campo e role=alert',
      )
      .toBeVisible()
    const email = page.getByLabel('E-mail', { exact: true })
    await email.fill('nao-e-email')
    await email.blur()
    await expect.soft(msg(page, 'Digite um email válido')).toBeVisible()
    // 254 cap: email() in shared/src/validator.ts is trim().max(254) piped into z.email() (a362a5de0, Vine -> Zod),
    // so above the cap Zod stops at max(254) and the message is the maxLength one, not the invalid email one.
    const longEmail = (k: number): string =>
      `${'a'.repeat(60)}@${[...Array<string>(3).fill('b'.repeat(60)), 'c'.repeat(k)].join('.')}.local`
    expect(longEmail(4)).toHaveLength(254)
    await email.fill(longEmail(4))
    await email.blur()
    await expect
      .soft(
        page.getByLabel('E-mail', { exact: true }),
        '254 caracteres e aceito',
      )
      .not.toHaveAttribute('aria-invalid', 'true')
    await email.fill(longEmail(5))
    await email.blur()
    await expect
      .soft(
        msg(page, 'Informe no máximo 254 caracteres'),
        '255 caracteres e recusado',
      )
      .toBeVisible()

    // Sign-up.
    await page.goto('/sign-up')
    await waitHydrated(page)
    await page.getByTestId('sign-up-submit-btn').click()
    await expect.soft(msg(page, 'Informe o nome')).toBeVisible()
    await expect.soft(msg(page, 'Informe o email')).toBeVisible()
    await expect.soft(msg(page, 'Informe a senha')).toBeVisible()
    await expect.soft(msg(page, 'Informe a confirmação da senha')).toBeVisible()
    const pwd = page.locator('input[type="password"]').first()
    const conf = page.locator('input[type="password"]').nth(1)
    await pwd.fill('Ab1!')
    await pwd.blur()
    // strongPassword() is min(8) since a362a5de0 (TASKS 4.22 "senha mínima de 8"); the message interpolates it.
    await expect
      .soft(msg(page, 'A senha deve ter no mínimo 8 caracteres'))
      .toBeVisible()
    await pwd.fill('abcdefgh')
    await pwd.blur()
    await expect
      .soft(
        msg(
          page,
          'A senha deve conter ao menos: 1 maiúscula, 1 minúscula, 1 número e 1 especial',
        ),
      )
      .toBeVisible()
    await pwd.fill('Senha@Forte123')
    await conf.fill('Senha@Outra123')
    await conf.blur()
    await page.getByTestId('sign-up-submit-btn').click()
    await expect.soft(msg(page, 'As senhas não conferem')).toBeVisible()

    // Password recovery.
    await page.goto('/forgot-password')
    await waitHydrated(page)
    await page.getByTestId('forgot-password-send-btn').click()
    await expect.soft(msg(page, 'Informe o email')).toBeVisible()

    // Password reset and setup admin use the same validator as sign-up (F-VAL-101/102): without a validated
    // code / with the setup completed those screens do not open; the rules are the ones checked above.
    await page.goto('/forgot-password/reset-password')
    await waitHydrated(page)
    test.info().annotations.push({
      type: 'observacao',
      description: `reset-password sem codigo: ${new URL(page.url()).pathname}`,
    })
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-VAL-102
  test('X-09a empty recovery code -> "Informe o código"', async ({
    page,
    errors,
  }) => {
    allowAnon(errors)
    resetRateLimit()
    await page.goto(
      '/forgot-password/validate-code?email=registered%40e2e.local',
    )
    await waitHydrated(page)
    const verify = page.getByTestId('forgot-password-verify-btn')
    expect.soft(errors.unexpected()).toEqual([])
    test.skip(
      !(await verify.isEnabled().catch(() => false)),
      'validate-code: "Verificar" desabilitado com o codigo vazio (a mensagem "Informe o código" nao aparece)',
    )
    await verify.click()
    await expect.soft(msg(page, 'Informe o código')).toBeVisible()
  })
})

test.describe('X-09 validation: signed-in forms (master)', () => {
  test.use({ storageState: statePath('master') })

  // covers: F-VAL-003 F-VAL-008 F-VAL-011 F-VAL-013 F-VAL-022 F-VAL-055 F-VAL-056 F-VAL-060 F-VAL-069 F-VAL-075
  // covers: F-VAL-080 F-VAL-085 F-VAL-103 F-VAL-104 F-VAL-105 F-VAL-106 F-VAL-107 F-VAL-108 F-VAL-109 F-VAL-111
  // covers: F-VAL-112 F-VAL-113 F-VAL-114 F-VAL-115 F-VAL-116 F-VAL-117 F-VAL-118 F-VAL-078 F-VAL-079 F-VAL-081
  // covers: F-VAL-082 F-VAL-084 F-VAL-086 F-VAL-027 F-VAL-046 F-VAL-110 F-VAL-083 F-VAL-119 F-VAL-120 F-VAL-121 F-VAL-122
  test('X-09b PT-BR messages of the user, group, menu, table, field, profile forms and the views dialogs', async ({
    page,
    errors,
  }) => {
    test.setTimeout(300_000)
    allowRowNoise(errors)
    const done: Array<string> = []
    const check = async (label: string, loc: Locator): Promise<void> => {
      const ok =
        (await loc.isVisible({ timeout: 8000 }).catch(() => false)) ||
        (await loc.waitFor({ timeout: 8000 }).then(
          () => true,
          () => false,
        ))
      done.push(`${(ok && 'ok') || 'FALTOU'} ${label}`)
      expect.soft(ok, label).toBe(true)
    }
    // User (create).
    await page.goto('/users/new')
    await waitHydrated(page)
    await page.getByRole('button', { name: 'Criar', exact: true }).click()
    await check('usuario: Informe o nome', msg(page, 'Informe o nome'))
    await check('usuario: Informe o email', msg(page, 'Informe o email'))
    await check('usuario: senha', msg(page, /Informe a senha|A senha deve/))
    // Group (create) without permission.
    await page.goto('/groups/new')
    await waitHydrated(page)
    await page.getByTestId('create-group-submit-btn').click()
    await check('grupo: Informe o nome', msg(page, 'Informe o nome'))
    await check(
      'grupo: Pelo menos uma permissão é obrigatória',
      msg(page, 'Pelo menos uma permissão é obrigatória'),
    )
    // Menu (create) empty.
    await page.goto('/menus/new')
    await waitHydrated(page)
    await page.getByRole('button', { name: 'Criar', exact: true }).click()
    await check('menu: Informe o nome', msg(page, 'Informe o nome'))
    // Table (create): format and cap.
    await page.goto('/tables/new/blank')
    await waitHydrated(page)
    const name = page
      .getByTestId('create-table-page')
      .getByRole('textbox')
      .first()
    await name.fill('@@@ invalido')
    await name.blur()
    await check('tabela: Formato inválido', msg(page, 'Formato inválido'))
    await name.fill('x'.repeat(45))
    await name.blur()
    await check(
      'tabela: Informe no máximo 40 caracteres',
      msg(page, 'Informe no máximo 40 caracteres'),
    )
    await name.fill('')
    await page.getByTestId('create-table-submit-btn').click()
    await check('tabela: Informe o nome', msg(page, 'Informe o nome'))
    // Clone: without template.
    await page.goto('/tables/clone')
    await waitHydrated(page)
    await page.getByTestId('clone-table-submit-btn').click()
    await check(
      'clone: Informe o nome / modelo',
      msg(page, /Informe o nome|Informe as tabelas de modelo/),
    )
    // Field (create): without name and without type.
    await page.goto('/tables/e2e-alvo/field/new')
    await waitHydrated(page)
    await page.getByTestId('create-field-submit-btn').click()
    // The field form labels `name` as "Título exibido" (fieldFormMessages, 420579c12), so the error asks for it.
    await check(
      'campo: Informe o título exibido',
      msg(page, 'Informe o título exibido'),
    )
    // Empty is `required`, which the provider translates as "Informe {{ field }}"; "Selecione o tipo" is only
    // for a value outside the enum (MAP F-VAL-085; X-09d accepts both).
    await check('campo: Informe o tipo', msg(page, 'Informe o tipo'))
    // Profile: short new password and without the current password.
    await page.goto('/profile')
    await waitHydrated(page)
    await page.getByTestId('profile-edit-btn').click()
    await page.getByTestId('profile-change-password-switch').click()
    await page.getByPlaceholder('Digite sua nova senha').fill('Ab1!')
    await page.getByPlaceholder('Confirme sua nova senha').fill('Ab1!x')
    await page.getByTestId('profile-update-submit-btn').click()
    // strongPassword() is min(8) (a362a5de0, TASKS 4.22).
    await check(
      'perfil: A nova senha deve ter no mínimo 8 caracteres',
      msg(page, 'A nova senha deve ter no mínimo 8 caracteres'),
    )
    await check(
      'perfil: Informe a senha atual',
      msg(page, 'Informe a senha atual'),
    )
    // VineJS stops at the field's first rule: `.confirmed` only runs with a new password that passes the length and the regex.
    await page.getByPlaceholder('Digite sua nova senha').fill('Senha@Forte1')
    await page.getByPlaceholder('Confirme sua nova senha').fill('Senha@Forte2')
    await page.getByTestId('profile-update-submit-btn').click()
    await check(
      'perfil: As senhas não conferem',
      msg(page, 'As senhas não conferem'),
    )
    await page.getByPlaceholder('Digite sua nova senha').fill('abcdefgh')
    await page.getByPlaceholder('Digite sua nova senha').blur()
    await check(
      'perfil: regex da nova senha',
      msg(
        page,
        'A nova senha deve conter ao menos: 1 maiúscula, 1 minúscula, 1 número e 1 especial',
      ),
    )
    await page.getByTestId('profile-update-cancel-btn').click()
    // Kanban "Adicionar outra lista" left here: on e2e-kanban (template) the Lista field comes locked and
    // the button does not show (FE-008), and the dialog submit stays disabled with an empty name, so
    // there is no message to measure. VIEW-KANBAN-02 covers the dialog on a board without the template.
    // Forum: empty "Adicionar canal" (master owns the table).
    await page.goto('/tables/e2e-forum')
    await waitHydrated(page)
    await page.getByRole('button', { name: 'Adicionar canal' }).click()
    const ch = page.getByRole('dialog').last()
    await expect(ch).toBeVisible()
    // The submit stays disabled with an empty or whitespace-only label (forum-channel-dialog.tsx,
    // `!label.trim()`): there is no message to trigger by clicking, as on the kanban.
    const submitCh = ch
      .getByRole('button', { name: /Criar|Salvar|Adicionar/ })
      .last()
    await expect
      .soft(submitCh, 'forum canal: rotulo vazio nao envia')
      .toBeDisabled()
    await ch.getByPlaceholder('Nome do canal').fill('   ')
    await expect
      .soft(submitCh, 'forum canal: rotulo so com espacos nao envia')
      .toBeDisabled()
    done.push('forum canal: submit desabilitado sem rotulo')
    await page.keyboard.press('Escape')
    await test
      .info()
      .attach('x09b.txt', { body: done.join('\n'), contentType: 'text/plain' })
    test.info().annotations.push({
      type: 'cobertura',
      description:
        'Nao exercitados pela UI neste teste: metodos (Monaco via CDN, F-VAL-083/110), imagem do editor rico (F-VAL-119), importacao por planilha (F-VAL-120), lote de arquivos (F-VAL-121), BPM (F-VAL-122) e as regras de menu por tipo (F-VAL-078/079/081/082) — cobertos nos fluxos TBL-09, RTE-03, TBL-03, ROW-11, TOOL-06 e MENU-01; o texto de cada um e conferido no catalogo (X-09d).',
    })
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-VAL-005 F-VAL-124 F-VAL-125 F-VAL-126 F-VAL-127 F-VAL-128 F-VAL-129 F-VAL-130 F-VAL-131 F-VAL-132
  // covers: F-VAL-133 F-VAL-134 F-VAL-135 F-VAL-136 F-VAL-137 F-VAL-138 F-VAL-139 F-VAL-140 F-VAL-141 F-VAL-142
  // covers: F-VAL-143 F-VAL-144 F-VAL-145 F-VAL-146 F-KEY-004
  test('X-09c record dynamic validation: formats, required and pure field rules', async ({
    page,
    errors,
  }) => {
    test.setTimeout(300_000)
    allowRowNoise(errors)
    errors.allow({ kind: 'http', status: 422 })
    const api = await master()
    const rule = (
      r: string,
      config: Record<string, unknown> = {},
    ): Array<{ rule: string; config: Record<string, unknown> }> => [
      { rule: r, config },
    ]
    const fields: Array<Record<string, unknown>> = [
      { name: 'Obrig', type: 'TEXT_SHORT', required: true },
      {
        name: 'Multi',
        type: 'DROPDOWN',
        multiple: true,
        required: true,
        dropdown: [{ id: 'a', label: 'A' }],
      },
      { name: 'FEmail', type: 'TEXT_SHORT', format: 'EMAIL' },
      { name: 'FUrl', type: 'TEXT_SHORT', format: 'URL' },
      { name: 'FInt', type: 'TEXT_SHORT', format: 'INTEGER' },
      { name: 'FDec', type: 'TEXT_SHORT', format: 'DECIMAL' },
      { name: 'FTel', type: 'TEXT_SHORT', format: 'PHONE' },
      { name: 'FCpf', type: 'TEXT_SHORT', format: 'CPF' },
      { name: 'FCnpj', type: 'TEXT_SHORT', format: 'CNPJ' },
      { name: 'RVazio', type: 'TEXT_SHORT', validations: rule('NOT_EMPTY') },
      { name: 'REmail', type: 'TEXT_SHORT', validations: rule('IS_EMAIL') },
      { name: 'RUrl', type: 'TEXT_SHORT', validations: rule('IS_URL') },
      { name: 'RNum', type: 'TEXT_SHORT', validations: rule('IS_NUMERIC') },
      {
        name: 'RAlfa',
        type: 'TEXT_SHORT',
        validations: rule('IS_ALPHA_NUMERIC'),
      },
      { name: 'RTel', type: 'TEXT_SHORT', validations: rule('IS_PHONE') },
      { name: 'RCpf', type: 'TEXT_SHORT', validations: rule('IS_CPF') },
      { name: 'RCnpj', type: 'TEXT_SHORT', validations: rule('IS_CNPJ') },
      {
        name: 'RFaixa',
        type: 'TEXT_SHORT',
        validations: rule('IS_IN_RANGE', { min: 1, max: 10 }),
      },
      {
        name: 'RNao',
        type: 'TEXT_SHORT',
        validations: rule('IS_NOT', { values: ['proibido'] }),
      },
      { name: 'RIban', type: 'TEXT_SHORT', validations: rule('IS_IBAN') },
    ]
    let slug: string | undefined
    const seeded: Array<{ name: string; ok: boolean }> = []
    try {
      const t = await scratch(api, 'Val', [])
      slug = t.slug
      for (const f of fields) {
        const res = await api.post(`/tables/${t.slug}/fields`, {
          data: {
            permissions: {
              list: { kind: 'PUBLIC', group: null },
              form: { kind: 'PUBLIC', group: null },
              detail: { kind: 'PUBLIC', group: null },
            },
            ...f,
          },
        })
        seeded.push({ name: String(f.name), ok: res.ok() })
        annotateWhen(!res.ok(), {
          type: 'semeadura',
          description: `campo ${String(f.name)} recusado: ${res.status()} ${(await res.text()).slice(0, 160)}`,
        })
      }
      // A field the server rejected stays out of the checks (noted above).
      const created = seeded.filter((f) => f.ok).map((f) => f.name)
      await page.goto(`/tables/${t.slug}`)
      await waitHydrated(page)
      await page.getByRole('link', { name: 'Registro', exact: true }).click()
      await expect(page.getByTestId('create-row-fields')).toBeVisible({
        timeout: 30_000,
      })
      const box = (label: string): Locator =>
        page
          .getByTestId('create-row-fields')
          .getByRole('textbox', { name: new RegExp(`^${label}\\b`) })
          .first()
      // Non-numeric keys blocked on INTEGER (F-KEY-004).
      for (const label of ['FInt'].filter((l) => created.includes(l))) {
        await box(label).pressSequentially('a1b2')
        await expect
          .soft(box(label), 'INTEGER bloqueia letras')
          .toHaveValue('12')
        await box(label).fill('1.5')
      }
      const values: Array<[string, string]> = [
        ['FEmail', 'x@'],
        ['FUrl', 'exemplo.com'],
        ['FDec', '1,2,3'],
        ['FTel', '123'],
        ['FCpf', '123'],
        ['FCnpj', '123'],
        ['RVazio', '   '],
        ['REmail', 'x@'],
        ['RUrl', 'abc'],
        ['RNum', '1,5'],
        ['RAlfa', 'á b'],
        ['RTel', '1'],
        ['RCpf', '1'],
        ['RCnpj', '1'],
        ['RFaixa', '20'],
        ['RNao', 'proibido'],
        ['RIban', 'XX00'],
      ]
      for (const [label, v] of values.filter(([l]) => created.includes(l))) {
        await box(label)
          .fill(v)
          .catch(() => null)
      }
      await page.getByRole('button', { name: 'Salvar', exact: true }).click()
      const expected: Array<[string, string | RegExp]> = [
        ['Obrig', 'Obrig é obrigatório'],
        ['Multi', 'Adicione ao menos um item a Multi'],
        ['FEmail', 'E-mail inválido'],
        ['FUrl', 'URL inválida. Use http:// ou https://'],
        ['FInt', 'Deve ser um número inteiro'],
        // rows_validation_format_decimal now carries the pt-BR example (ce5f8f3cb).
        ['FDec', 'Deve ser um número decimal (ex.: 1.234,56)'],
        ['FTel', 'Telefone inválido'],
        ['FCpf', 'CPF inválido'],
        ['FCnpj', 'CNPJ inválido'],
        ['RVazio', 'RVazio não pode ser vazio'],
        ['REmail', 'Formato de e-mail inválido'],
        ['RUrl', 'Formato de URL inválido'],
        ['RNum', 'Deve ser um número'],
        ['RAlfa', 'Deve conter apenas letras e números'],
        ['RTel', 'Formato de telefone inválido'],
        ['RCpf', 'Formato de CPF inválido'],
        ['RCnpj', 'Formato de CNPJ inválido'],
        ['RFaixa', 'Deve ser menor ou igual a 10'],
        ['RNao', 'Valor não permitido'],
        ['RIban', 'IBAN inválido'],
      ]
      const report: Array<string> = []
      for (const [label, text] of expected.filter(([l]) =>
        created.includes(l),
      )) {
        const seen = await page
          .getByText(text, { exact: typeof text === 'string' })
          .first()
          .isVisible({ timeout: 3000 })
          .catch(() => false)
        report.push(`${(seen && 'ok') || 'FALTOU'} ${label}: ${String(text)}`)
        expect.soft(seen, `${label}: "${String(text)}"`).toBe(true)
      }
      // Range: below the minimum and non-numeric.
      for (const label of ['RFaixa'].filter((l) => created.includes(l))) {
        await box(label).fill('0')
        await page.getByRole('button', { name: 'Salvar', exact: true }).click()
        await expect
          .soft(page.getByText('Deve ser maior ou igual a 1').first())
          .toBeVisible()
        await box(label).fill('abc')
        await page.getByRole('button', { name: 'Salvar', exact: true }).click()
        await expect
          .soft(page.getByText('Deve ser um número', { exact: true }).first())
          .toBeVisible()
      }
      await test.info().attach('x09c.txt', {
        body: report.join('\n'),
        contentType: 'text/plain',
      })
      test.info().annotations.push({
        type: 'cobertura',
        description:
          'F-VAL-146: regras de banco (is-unique...) nao rodam no cliente; so o 422 do servidor no submit.',
      })
    } finally {
      await drop(api, slug)
    }
    expect.soft(errors.unexpected()).toEqual([])
  })
})

// ------------------------------------------------------------------ F-VAL on screen (X-09d)

/**
 * Each catalog message (MAP 13.16.2-13.16.4) that some frontend form can produce
 * is triggered on screen and checked under the field. Grouped by form; each row is
 * `[id, trigger, message]`. What no form produces goes to the static test X-09e, one by one,
 * with the reason.
 */
test.describe('X-09d validation: F-VAL triggered on screen (master)', () => {
  test.use({ storageState: statePath('master') })

  const under = (scope: Locator | Page, text: string | RegExp): Locator =>
    scope
      .locator('[data-slot="field-error"], [role="alert"]', { hasText: text })
      .first()

  // covers: F-VAL-087 F-VAL-088 F-VAL-090 F-VAL-032 F-VAL-037
  test('X-09d user and field: labels (o nome, o email, o grupo, o tipo) and chip limit (min, integer)', async ({
    page,
    errors,
  }) => {
    allowRowNoise(errors)
    await page.goto('/users/new')
    await waitHydrated(page)
    await page.getByRole('button', { name: 'Criar', exact: true }).click()
    for (const [id, text] of [
      ['F-VAL-087', 'Informe o nome'],
      ['F-VAL-087', 'Informe o email'],
      ['F-VAL-088', 'Informe o grupo'],
    ] as const)
      await expect
        .soft(under(page, text), `${id} usuario: "${text}"`)
        .toBeVisible()

    await page.goto('/tables/e2e-alvo/field/new')
    await waitHydrated(page)
    await expect(page.getByTestId('create-field-form')).toBeVisible({
      timeout: 30_000,
    })
    await page.getByTestId('create-field-submit-btn').click()
    // The `type` label ("o tipo") is what F-VAL-090 checks; the verb (Informe x Selecione) is F-VAL-085's, measured in X-09b.
    await expect
      .soft(
        under(page, /^(Informe|Selecione) o tipo$/),
        'F-VAL-090 campo: rotulo `type` ("o tipo")',
      )
      .toBeVisible()
    await page.getByLabel(/^Título exibido/).fill('Chips')
    await choose(
      page,
      page.getByTestId('table-field-type-select').getByRole('combobox'),
      'Dropdown',
    )
    await page.getByRole('switch', { name: 'Permitir múltiplos' }).click()
    const chipsBox = page.getByTestId('table-field-visible-chips-limit')
    const chips = page.getByTestId('table-field-visible-chips-limit-input')
    // F-VAL-032: the Base UI NumberField (min=1, allowOutOfRange false) clamps 0 to 1 on blur (36203261d), so the
    // "maior ou igual a 1" message cannot show on screen; the clamp is what the user sees. Not submitted: with 1 the
    // form would be valid and leave the page, taking the next case with it.
    await chips.fill('0')
    await chips.blur()
    await expect
      .soft(chips, 'F-VAL-032 limite de chips = 0 vira 1 no blur')
      .toHaveValue('1')
    // The Base UI NumberField parses with the runtime locale (pt-BR): "." is the group separator
    // (1.5 reads as 15, an integer), the decimal mark is "," (table-field-visible-chips-limit.tsx).
    await chips.fill('1,5')
    await page.getByTestId('create-field-submit-btn').click()
    await expect
      .soft(
        under(chipsBox, 'Informe um número inteiro'),
        'F-VAL-037 limite de chips = 1.5: "Informe um número inteiro"',
      )
      .toBeVisible()
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-VAL-051 F-VAL-096 F-VAL-032 F-VAL-033 F-VAL-037
  test('X-09d rich editor image: address (empty, scheme) and numerics (min, max, integer)', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    allowRowNoise(errors)
    allowEditorNoise(errors)
    const api = await master()
    const t = await richTable(api)
    try {
      const ed = await openRichEdit(page, t.slug, await richRow(api, t.slug))
      await toolbarButton(ed, 'Imagem').click()
      const dlg = page.getByTestId('rich-editor-image-dialog')
      await expect(dlg).toBeVisible()
      const src = dlg.locator('#image-dialog-src')
      await src.fill('ftp://x/foto.png')
      await src.blur()
      await expect
        .soft(
          under(
            dlg,
            'Informe uma URL (https://...), um caminho do sistema (/...) ou uma data URL',
          ),
          'F-VAL-051 src.regex',
        )
        .toBeVisible()
      await src.fill('')
      await src.blur()
      await expect
        .soft(
          under(dlg, 'Informe o endereço da imagem'),
          'F-VAL-096 rotulo `src` ("o endereço da imagem")',
        )
        .toBeVisible()
      // The numerics (ImagePixelInput) set aria-invalid and render <FieldError> under the field.
      for (const [id, sel, value, text] of [
        [
          'F-VAL-032',
          '#image-dialog-width',
          '0',
          'Informe um valor maior ou igual a 1',
        ],
        [
          'F-VAL-037',
          '#image-dialog-width',
          '1.5',
          'Informe um número inteiro',
        ],
      ] as const) {
        const input = dlg.locator(sel)
        await input.fill(value)
        await input.blur()
        await expect
          .soft(input, `${id} ${sel}=${value} invalido`)
          .toHaveAttribute('aria-invalid', 'true')
        await expect
          .soft(
            under(dlg, text),
            `${id} ${sel}=${value}: "${text}" embaixo do campo`,
          )
          .toBeVisible({ timeout: 3000 })
        await input.fill('')
      }
      // F-VAL-033 (max): the NumberField clamps to `max` on blur (image-dialog-fields.tsx:ImagePixelInput, "min/max
      // clamp on blur"), so the value above the cap never stays invalid: it comes back as the cap itself.
      for (const [id, sel, value, cap] of [
        ['F-VAL-033', '#image-dialog-width', '10001', '10000'],
        ['F-VAL-033', '#image-dialog-border', '101', '100'],
      ] as const) {
        const input = dlg.locator(sel)
        await input.fill(value)
        await input.blur()
        await expect
          .soft(input, `${id} ${sel}=${value} vira ${cap} no blur`)
          .toHaveValue(cap)
        await expect
          .soft(input, `${id} ${sel}=${value} nao fica invalido`)
          .not.toHaveAttribute('aria-invalid', 'true')
        await input.fill('')
      }
      await page.keyboard.press('Escape')
    } finally {
      await drop(api, t.slug)
    }
    expect.soft(errors.unexpected()).toEqual([])
  })

  // covers: F-VAL-091 F-VAL-094
  test('X-09d import and settings: "Informe o nome da lista" and "Informe o nome do sistema"', async ({
    page,
    errors,
  }) => {
    test.setTimeout(180_000)
    allowRowNoise(errors)
    // "Continuar" with an empty name triggers the message: the validation toast is expected.
    errors.allow({ kind: 'toast-error', text: /Confira os campos destacados/ })
    // Import: "Nome da tabela" step with the name erased (`listName` label).
    await page.goto('/tables/new')
    await waitHydrated(page)
    await page.getByTestId('new-table-from-file-card').click()
    await expect(page.getByTestId('file-import-page')).toBeVisible({
      timeout: 30_000,
    })
    await page
      .getByTestId('file-import-dropzone-root')
      .locator('input[type="file"]')
      .setInputFiles(files.csvNewTable())
    await expect(page.getByTestId('file-import-selected-file')).toBeVisible()
    const an = waitApi(
      page,
      'POST',
      /\/tables\/imports\/[^/]+\/analyze$/,
      60_000,
    )
    await page.getByTestId('file-import-next-btn').click()
    expect((await an).status()).toBeLessThan(300)
    const step = page.getByTestId('file-import-step-name')
    await expect(step).toBeVisible({ timeout: 30_000 })
    const listName = page.getByLabel(/^Nome da tabela/)
    await listName.fill('')
    await listName.blur()
    await page.getByTestId('file-import-next-btn').click()
    await expect
      .soft(
        under(page, 'Informe o nome da lista'),
        'F-VAL-091 rotulo `listName`',
      )
      .toBeVisible()

    // Settings: system name erased (`SYSTEM_NAME` label); cancels without saving.
    await page.goto('/settings')
    await waitHydrated(page)
    await page.getByTestId('settings-system-name-edit-btn').click()
    const form = page.getByTestId('settings-system-name-form')
    await expect(form).toBeVisible({ timeout: 30_000 })
    await form.getByLabel('Nome do sistema', { exact: true }).fill('')
    await form.getByLabel('Descrição do sistema', { exact: true }).click()
    await expect
      .soft(
        under(form, 'Informe o nome do sistema'),
        'F-VAL-094 rotulo `SYSTEM_NAME`',
      )
      .toBeVisible()
    await page.getByTestId('settings-system-name-cancel-btn').click()
    expect.soft(errors.unexpected()).toEqual([])
  })
})

// ------------------------------------------------------------------ unreachable from the screen (static)

/** Labels (FIELD_LABELS) whose whole group shows in no screen message. */
const UNREACHABLE_LABELS: Record<string, string> = {
  // unreachable from the screen: _id/id/slug/extensionId/pkg only in params and bodies built by the code; the extension menu uses its own message (F-VAL-079)
  'F-VAL-089': 'identificadores',
  // unreachable from the screen: trashed/startDate/endDate are optional listing filters, with no rule citing the label
  'F-VAL-092': 'listagem',
  // unreachable from the screen: the scripts only have asyncIife/maxLength, whose messages do not cite the label (F-VAL-083 and F-VAL-028)
  'F-VAL-093': 'scripts',
  // unreachable from the screen: *File are optional; position ('0') and privacy ('publico') are born filled by a select with no empty option; relationship.* comes from selects/switches
  'F-VAL-095': 'campos so de tela',
}

// covers: F-VAL-009 F-VAL-010 F-VAL-012 F-VAL-014 F-VAL-015 F-VAL-016 F-VAL-017 F-VAL-018 F-VAL-020 F-VAL-021
// covers: F-VAL-023 F-VAL-024 F-VAL-025 F-VAL-026 F-VAL-029 F-VAL-030 F-VAL-031 F-VAL-034 F-VAL-035 F-VAL-036
// covers: F-VAL-038 F-VAL-039 F-VAL-040 F-VAL-041 F-VAL-042 F-VAL-043 F-VAL-044 F-VAL-045 F-VAL-047 F-VAL-048
// covers: F-VAL-049 F-VAL-050 F-VAL-052 F-VAL-057 F-VAL-059 F-VAL-061 F-VAL-062 F-VAL-063 F-VAL-064 F-VAL-065
// covers: F-VAL-066 F-VAL-067 F-VAL-068 F-VAL-070 F-VAL-071 F-VAL-072 F-VAL-073 F-VAL-074 F-VAL-076 F-VAL-077
// covers: F-VAL-089 F-VAL-092 F-VAL-093 F-VAL-095 F-VAL-123
test('X-09e messages and labels unreachable from the screen: the map text exists in the frontend provider', () => {
  // frontend/src/lib/validator.ts left in 3a4034bab (forms use the shared validator): the provider text now lives in
  // frontend validator-messages.ts and in the shared validator + pt-br dictionary.
  const src = [
    join(FRONT, 'src/lib/validator-messages.ts'),
    join(SHARED, 'src/validator.ts'),
    join(SHARED, 'src/validator.pt-br.ts'),
  ]
    .map((f) => readFileSync(f, 'utf8'))
    .join('\n')
  const mapa = readFileSync(MAPA, 'utf8')
  const section = mapa.slice(
    mapa.indexOf('#### 13.16.2'),
    mapa.indexOf('#### 13.16.5'),
  )
  const { faltando, vistos } = mapGaps(section, src)
  const withoutRow = [
    ...Object.keys(UNREACHABLE),
    ...Object.keys(UNREACHABLE_LABELS),
  ].filter((id) => !vistos.has(id))
  expect
    .soft(withoutRow, 'ids inalcancaveis sem linha no MAPA 13.16')
    .toEqual([])
  // unreachable from the screen: F-VAL-123 DialogExampleFormValidator was declared and no form used it; it left with
  // frontend/src/lib/validator.ts (3a4034bab), so it must not exist anywhere in the shared validator either.
  const example = src.includes('DialogExampleFormValidator')
  test.info().annotations.push({
    type: 'observacao',
    description: `F-VAL-123 DialogExampleFormValidator declarado: ${example}`,
  })
  expect
    .soft(
      faltando,
      `${faltando.length} textos do mapa ausentes do codigo:\n${faltando.join('\n')}`,
    )
    .toEqual([])
})
