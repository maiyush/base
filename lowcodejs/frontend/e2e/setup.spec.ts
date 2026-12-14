import { writeFileSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { ANON } from './support/actors'
import {
  clientNav,
  countRequests,
  dialog,
  expectToast,
  pickOption,
  waitApi,
} from './support/base-ui'
import {
  DRIVER,
  MASTER_EMAIL,
  MASTER_PASSWORD,
  SYSTEM_NAME,
  WORKSPACE_NAME,
  resetRateLimit,
} from './support/env'
import { files } from './support/files'
import { typed } from './support/narrow'
import {
  SESSION,
  backToStep,
  openStep,
  restoreMaster,
  submit,
  unlock,
} from './support/setup'
import { expect, test } from './support/test'

/**
 * SETUP-* (docs/USER-FLOWS.md 2.1) — only on a wiped database (E2E_RUN_SETUP=1, setup-wizard project).
 * The wizard is not idempotent: serial, no retry. After the admin step the MASTER has a session;
 * the cookies stay in .auth/_setup.json and each following test puts them back in the fixture context.
 */
// No `serial`: a (soft) finding in one step must not abort the rest of the wizard.
test.describe.configure({ retries: 0 })
test.use({ storageState: ANON })

/**
 * The Postgres card in the wizard, in both server states. The wizard runs once
 * per installation and is not split into tests: the state (with or without `DATA_POSTGRES_URL`)
 * picks the check.
 */
const POSTGRES_CARD_CHECK = {
  // Without DATA_POSTGRES_URL: Indisponivel and does not select.
  true: async (page: Page): Promise<void> => {
    const pg = page.getByTestId('setup-data-driver-postgres')
    const pgCard = page.getByTestId('setup-data-driver-postgres-card')
    await expect.soft(pgCard).toContainText('Indisponível')
    await expect
      .soft(pgCard)
      .toContainText('O servidor não tem DATA_POSTGRES_URL configurada')
    // The radio stays disabled (aria-disabled): a normal click waits for it to enable and timed
    // out. Forced, it checks that the click does not check it.
    // eslint-disable-next-line playwright/no-force-option -- the radio is disabled on purpose: the forced click proves it stays unchecked
    await pg.click({ force: true })
    await expect.soft(pg).toHaveAttribute('aria-checked', 'false')
    expect(DRIVER, 'rodada Postgres sem Postgres disponivel no wizard').toBe(
      'mongo',
    )
  },
  // Keyboard: arrow selects the next one, Space/Enter select, Tab leaves.
  false: async (page: Page): Promise<void> => {
    const group = page.getByRole('radiogroup', {
      name: 'Banco das tabelas de dados',
    })
    const mongo = page.getByTestId('setup-data-driver-mongo')
    const pg = page.getByTestId('setup-data-driver-postgres')
    await mongo.focus()
    await page.keyboard.press('ArrowDown')
    await expect.soft(pg).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('ArrowUp')
    await expect.soft(mongo).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Tab')
    await expect.soft(group.locator(':focus')).toHaveCount(0)
  },
} satisfies Record<`${boolean}`, (page: Page) => Promise<void>>

test.beforeEach(() => resetRateLimit())

// covers: F-SETUP-003 F-SETUP-013 F-SETUP-014 F-SETUP-015 F-SETUP-016 F-SETUP-002
test('SETUP-10 out-of-order step opens "Etapa nao disponivel"', async ({
  page,
  errors,
}) => {
  errors.allow({ kind: 'http', status: 401 })
  await unlock(page)
  await page.goto('/setup')
  await expect(page).toHaveURL(/\/setup\/admin/)

  // Client navigation: the hard load goes through SSR without the secret (it only exists in
  // sessionStorage), the server does not count the step and, since the F5 mid-wizard fix,
  // the layout does not block what it does not know. On the client the status comes with the secret.
  await clientNav(page, '/setup/paging')
  await expect(page).toHaveURL(/\/setup\/admin\?blocked=paging/)
  const d = dialog(page, 'Etapa não disponível')
  await expect(d).toBeVisible()
  await expect
    .soft(d)
    .toContainText(
      'A etapa "Paginação" ainda não pode ser acessada. Complete as etapas anteriores primeiro.',
    )
  // It is a Dialog, not an AlertDialog.
  await expect.soft(page.getByRole('alertdialog')).toHaveCount(0)
  await d.getByRole('button', { name: 'Entendi' }).click()
  await expect(d).toBeHidden()
  await expect.soft(page).not.toHaveURL(/blocked=/)

  // Esc closes and clears ?blocked.
  await clientNav(page, '/setup/email')
  await expect(d).toBeVisible()
  await page.keyboard.press('Escape')
  await expect.soft(d).toBeHidden()
  await expect.soft(page).not.toHaveURL(/blocked=/)

  // Outside click closes.
  await clientNav(page, '/setup/logos')
  await expect(d).toBeVisible()
  await page.mouse.click(5, 5)
  await expect.soft(d).toBeHidden()

  // Botao X (sr-only "Fechar").
  await clientNav(page, '/setup/storage')
  await expect(d).toBeVisible()
  await d.getByRole('button', { name: 'Fechar' }).click()
  await expect.soft(d).toBeHidden()

  // Unknown value: shows it raw.
  await page.goto('/setup/admin?blocked=xyz')
  await expect
    .soft(d)
    .toContainText('A etapa "xyz" ainda não pode ser acessada')
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-SETUP-001 F-SETUP-005 F-SETUP-006 F-SETUP-007 F-SETUP-008 F-SETUP-009 F-SETUP-010 F-SETUP-011
test('SETUP-01 fresh installation leads to the wizard and asks for the secret', async ({
  page,
  errors,
}) => {
  errors.allow({ kind: 'http', status: 401 })
  await page.goto('/')
  await expect(page).toHaveURL(/\/setup\/admin/)
  await expect(page.getByText('Segredo de instalação')).toBeVisible()
  await expect
    .soft(page.getByText('[Setup] Segredo de bootstrap desta execucao:'))
    .toBeVisible()
  const input = page.getByLabel('Segredo')
  await expect
    .soft(input)
    .toHaveAttribute('placeholder', 'Cole o segredo do log')
  const cont = submit(page, 'Continuar')
  await expect.soft(cont).toBeDisabled()
  await input.fill('   ')
  await expect.soft(cont, 'so espacos habilita o Continuar').toBeDisabled()

  // Guards: public and private routes lead to the wizard.
  for (const path of ['/sign-up', '/forgot-password', '/tables']) {
    await page.goto(path)
    await expect
      .soft(page, `${path} deveria ir para /setup/admin`)
      .toHaveURL(/\/setup\/admin/)
  }
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-SETUP-011 F-SETUP-029 F-SETUP-010
test('SETUP-01a wrong secret: the gate checks on the server and does not open the wizard', async ({
  page,
  errors,
}) => {
  errors.allow({ kind: 'http', status: 401 })
  await page.goto('/setup/admin')
  await page.getByLabel('Segredo').fill('errado-123')
  // F10-05: the gate asks for the status with the secret; without the current step in the
  // response, the secret was rejected and the wizard does not open.
  await submit(page, 'Continuar').click()
  await expect(page.getByRole('alert')).toContainText('recusou este segredo')
  await expect(page.getByText('Criar Administrador')).toHaveCount(0)
  expect(
    await page.evaluate(() => sessionStorage.getItem('lcjs:setup-secret')),
  ).toBeNull()
  // The secret can be fixed without a new tab.
  await expect(page.getByLabel('Segredo')).toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-SETUP-012 F-SETUP-017 F-SETUP-018 F-SETUP-019 F-SETUP-020 F-SETUP-021 F-SETUP-022 F-SETUP-023
// covers: F-SETUP-024 F-SETUP-025 F-SETUP-026 F-SETUP-027 F-SETUP-028 F-SETUP-029
test('SETUP-02 Administrator step (form routes/setup/-components/admin.tsx)', async ({
  page,
  errors,
}) => {
  errors.allow({ kind: 'http', status: 401 })
  await unlock(page)
  await page.goto('/setup/admin')
  await expect(page.getByText('Criar Administrador')).toBeVisible()
  await expect.soft(page).toHaveTitle(/Setup - Administrador/)
  await expect
    .soft(
      page.getByText('Crie a conta do administrador principal da plataforma'),
    )
    .toBeVisible()

  const stepper = page.getByRole('navigation', { name: 'Progresso do setup' })
  await expect.soft(stepper).toBeVisible()
  for (const label of [
    'Administrador',
    'Identidade',
    'Banco de dados',
    'Armazenamento',
    'Logos',
    'Uploads',
    'Paginação',
    'Email',
  ])
    await expect.soft(stepper.getByText(label, { exact: true })).toBeAttached()

  const posts = countRequests(page, 'POST', /\/setup\/step\/admin$/)
  const btn = submit(page, 'Criar e continuar')

  // (a) empty.
  await btn.click()
  await expect.soft(page.getByText('Informe o nome')).toBeVisible()
  await expect.soft(page.getByText('Informe o email')).toBeVisible()
  await expect
    .soft(page.getByText(/Informe a senha|A senha deve/).first())
    .toBeVisible()
  expect.soft(posts(), 'form vazio nao pode requisitar').toBe(0)

  // (b) invalid e-mail.
  await page.locator('#name').fill('Master E2E')
  await page.locator('#email').fill('nao-e-email')
  await page.locator('#email').blur()
  await expect.soft(page.getByText('Digite um email válido')).toBeVisible()

  // (c) weak password.
  await page.locator('#password').fill('abcdefg1')
  await page.locator('#password').blur()
  await expect
    .soft(
      page.getByText(
        'A senha deve conter ao menos: 1 maiúscula, 1 minúscula, 1 número e 1 especial',
      ),
    )
    .toBeVisible()

  // Olhos.
  await page.getByRole('button', { name: 'Mostrar senha', exact: true }).click()
  await expect.soft(page.locator('#password')).toHaveAttribute('type', 'text')
  await page
    .getByRole('button', { name: 'Mostrar confirmação de senha' })
    .click()
  await expect
    .soft(page.locator('#confirmPassword'))
    .toHaveAttribute('type', 'text')

  // (d) different confirmation.
  await page.locator('#password').fill(MASTER_PASSWORD)
  await page.locator('#confirmPassword').fill('Outra@Senha123')
  await page.locator('#confirmPassword').blur()
  await expect.soft(page.getByText('As senhas não conferem')).toBeVisible()
  expect.soft(posts()).toBe(0)

  // Valid + (e) double click = one POST.
  await page.locator('#email').fill(MASTER_EMAIL)
  await page.locator('#confirmPassword').fill(MASTER_PASSWORD)
  const created = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' &&
      /\/setup\/step\/admin$/.test(r.url()) &&
      r.status() < 300,
  )
  await btn.dblclick()
  expect((await created).status()).toBeLessThan(300)
  await expectToast(page, 'success', 'Administrador criado com sucesso')
  await expect(page).toHaveURL(/\/setup\/name/)
  await page.context().storageState({ path: SESSION })
  // No wait: both clicks of the double click went out before the response, toast and redirect
  // awaited above, so a second POST would already be counted.
  expect
    .soft(
      posts(),
      'duplo clique em "Criar e continuar" disparou mais de um POST',
    )
    .toBe(1)

  // F-SETUP-004: going back to a completed step is not blocked.
  await page.goto('/setup/admin')
  await expect.soft(page.getByText('Criar Administrador')).toBeVisible()
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-SETUP-030 F-SETUP-031 F-SETUP-032 F-SETUP-033 F-SETUP-034 F-SETUP-035 F-SETUP-036 F-SETUP-037 F-SETUP-038
test('SETUP-03 Identity step (form routes/setup/-components/name.tsx)', async ({
  page,
  errors,
}) => {
  await restoreMaster(page)
  await openStep(page, 'name')
  await expect(page.getByText('Identidade do Sistema')).toBeVisible()
  await expect.soft(page).toHaveTitle(/Setup - Identidade/)

  // F5 mid-wizard: the SSR guard queries /setup/status without the secret and traps the
  // user in "Etapa nao disponivel" (setup/layout.tsx:33-62 + status.controller.ts:43).
  await page.reload()
  await expect
    .soft(page, 'F5 na etapa Identidade expulsa o usuario do wizard')
    .toHaveURL(/\/setup\/name$/)
  await expect
    .soft(
      dialog(page, 'Etapa não disponível'),
      'F5 abre "Etapa nao disponivel"',
    )
    .toHaveCount(0)
  await backToStep(page, 'name')
  await expect(page.getByText('Identidade do Sistema')).toBeVisible()
  await expect
    .soft(page.getByText('Esta instalação se tornará o ambiente padrão'))
    .toBeVisible()

  // (a) empty: the form schema (Zod, not the browser) blocks the submit and
  // marks the field: `aria-required` on the input since 05669eb0, so there is
  // no native `validity` to read (TASKS 20.38, `_standards/frontend.md` §10.3).
  const puts = countRequests(page, 'PUT', /\/setup\/step\/name$/)
  await submit(page, 'Salvar e continuar').click()
  await expect
    .soft(
      page.locator('#SYSTEM_NAME'),
      'Nome do Sistema vazio deveria ser barrado',
    )
    .toHaveAttribute('aria-invalid', 'true')
  expect.soft(puts()).toBe(0)

  await page.locator('#SYSTEM_NAME').fill(SYSTEM_NAME)
  await expect
    .soft(
      page.locator('#WORKSPACE_NAME'),
      'ambiente acompanha o nome do sistema',
    )
    .toHaveValue(SYSTEM_NAME)
  await expect.soft(page.getByText('Endereço: /w/lowcode-e2e')).toBeVisible()
  await page.locator('#WORKSPACE_NAME').fill(WORKSPACE_NAME)
  await expect.soft(page.getByText('Endereço: /w/ambiente-e2e')).toBeVisible()
  await page.locator('#SYSTEM_NAME').fill(`${SYSTEM_NAME}!`)
  await expect
    .soft(
      page.locator('#WORKSPACE_NAME'),
      'depois de editado fica independente',
    )
    .toHaveValue(WORKSPACE_NAME)
  await page.locator('#SYSTEM_NAME').fill(SYSTEM_NAME)

  // (b) Select shows the label, not `pt-br`.
  const locale = page.locator('#LOCALE')
  await expect.soft(locale).toContainText('Português (Brasil)')
  await expect.soft(locale).not.toContainText('pt-br')
  await pickOption(page, locale, 'English (United States)')
  await expect.soft(locale).toContainText('English (United States)')
  await pickOption(page, locale, 'Português (Brasil)')

  const res = waitApi(page, 'PUT', /\/setup\/step\/name$/)
  await submit(page, 'Salvar e continuar').click()
  expect((await res).status()).toBeLessThan(300)
  await expectToast(page, 'success', 'Etapa concluída')
  await expect(page).toHaveURL(/\/setup\/database/)
  await expect.soft(page).toHaveTitle(new RegExp(`- ${SYSTEM_NAME}$`))
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-SETUP-039 F-SETUP-040 F-SETUP-041 F-SETUP-042 F-SETUP-043 F-SETUP-044 F-SETUP-045 F-SETUP-046
test('SETUP-04 Database step', async ({ page, errors }) => {
  await restoreMaster(page)
  await openStep(page, 'database')
  await expect(page.getByText('Esta escolha é definitiva')).toBeVisible()
  await expect.soft(page).toHaveTitle(/Setup - Banco de dados/)
  const group = page.getByRole('radiogroup', {
    name: 'Banco das tabelas de dados',
  })
  const mongo = page.getByTestId('setup-data-driver-mongo')
  const pg = page.getByTestId('setup-data-driver-postgres')
  await expect.soft(group).toBeVisible()
  await expect.soft(mongo).toHaveAttribute('aria-checked', 'true')
  await expect.soft(mongo).toHaveAttribute('tabindex', '0')

  // The radio is the RadioGroupItem; the option text lives on the card (the <label>).
  const pgDisabled = (await pg.getAttribute('aria-disabled')) === 'true'
  await POSTGRES_CARD_CHECK[`${pgDisabled}`](page)
  await { mongo, postgres: pg }[DRIVER].click()

  const res = waitApi(page, 'PUT', /\/setup\/step\/database$/)
  await submit(page, 'Salvar e continuar').click()
  const r = await res
  expect(r.status()).toBeLessThan(300)
  expect
    .soft(
      typed<Record<string, unknown>>(JSON.parse(r.request().postData() ?? '{}'))
        .DATA_DRIVER,
    )
    .toBe(DRIVER)
  await expectToast(page, 'success', 'Etapa concluída')
  await expect(page).toHaveURL(/\/setup\/storage/)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-SETUP-047 F-SETUP-048 F-SETUP-049 F-SETUP-050 F-SETUP-051 F-SETUP-052 F-SETUP-053 F-SETUP-054
// covers: F-SETUP-055 F-SETUP-056 F-SETUP-057 F-SETUP-058 F-SETUP-059
test('SETUP-05 Storage step', async ({ page, errors }) => {
  await restoreMaster(page)
  await openStep(page, 'storage')
  await expect(
    page.getByText('Configure onde os arquivos serão armazenados'),
  ).toBeVisible()
  const s3 = page.getByRole('switch', { name: 'Habilitar S3' })
  // SwitchCard: without the 'Inativo/Ativo' text beside it; the state is the switch's.
  await expect.soft(s3).not.toBeChecked()
  await expect.soft(page.locator('#STORAGE_ENDPOINT')).toHaveCount(0)

  await s3.click()
  await expect.soft(s3).toBeChecked()
  for (const id of [
    'STORAGE_ENDPOINT',
    'STORAGE_REGION',
    'STORAGE_BUCKET',
    'STORAGE_ACCESS_KEY',
    'STORAGE_SECRET_KEY',
  ])
    await expect.soft(page.locator(`#${id}`)).toBeVisible()
  await expect.soft(page.locator('#STORAGE_REGION')).toHaveValue('us-east-1')

  await page.locator('#STORAGE_ACCESS_KEY').fill('AKIA-E2E')
  await page.getByRole('button', { name: 'Mostrar access key' }).click()
  await expect
    .soft(page.locator('#STORAGE_ACCESS_KEY'))
    .toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Ocultar access key' }).click()
  await page.locator('#STORAGE_SECRET_KEY').fill('segredo-e2e')
  await page.getByRole('button', { name: 'Mostrar secret key' }).click()
  await expect
    .soft(page.locator('#STORAGE_SECRET_KEY'))
    .toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Ocultar secret key' }).click()

  // (a) S3 on with empty required fields: the form blocks; with `noValidate`, the toast.
  const puts = countRequests(page, 'PUT', /\/setup\/step\/storage$/)
  await submit(page, 'Salvar e continuar').click()
  expect.soft(puts(), 'S3 incompleto nao pode requisitar').toBe(0)
  await page.locator('form').evaluate((f: HTMLFormElement) => {
    f.noValidate = true
  })
  // The native check left the focus on Endpoint: blur first. Clicking straight away, the blur
  // inserts the field error, the button moves and the click is lost (TASKS 2.20).
  await page.locator('#STORAGE_ENDPOINT').blur()
  await submit(page, 'Salvar e continuar').click()
  await expectToast(
    page,
    'error',
    'Preencha todos os campos obrigatórios do S3',
  )
  expect.soft(puts()).toBe(0)

  // (b) turning off hides and saves local.
  await s3.click()
  await expect.soft(page.locator('#STORAGE_ENDPOINT')).toHaveCount(0)
  const res = waitApi(page, 'PUT', /\/setup\/step\/storage$/)
  await submit(page, 'Salvar e continuar').click()
  const r = await res
  expect(r.status()).toBeLessThan(300)
  expect
    .soft(JSON.parse(r.request().postData() ?? '{}'))
    .toEqual({ STORAGE_DRIVER: 'local' })
  await expectToast(page, 'success', 'Etapa concluída')
  await expect(page).toHaveURL(/\/setup\/logos/)
  errors.allow({
    kind: 'toast-error',
    text: /Preencha todos os campos obrigatórios do S3/,
  })
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-SETUP-060 F-SETUP-061 F-SETUP-062 F-SETUP-063 F-SETUP-064 F-SETUP-065 F-SETUP-066
test('SETUP-06 Logos step', async ({ page, errors }) => {
  errors.allow({ kind: 'toast-error', text: /Tipo de arquivo não aceito/ })
  await restoreMaster(page)
  await openStep(page, 'logos')
  await expect(page.getByText('Configure os logos da plataforma')).toBeVisible()
  const inputs = page.getByTestId('file-upload-input')
  await expect.soft(inputs).toHaveCount(2)

  // (b) .txt rejected.
  await inputs.nth(0).setInputFiles(files.txt())
  await expectToast(page, 'error', 'Tipo de arquivo não aceito')

  const done = waitApi(page, 'POST', /\/files\/[^/]+\/complete$/)
  await inputs.nth(0).setInputFiles(files.png())
  expect.soft((await done).status()).toBeLessThan(300)
  const done2 = waitApi(page, 'POST', /\/files\/[^/]+\/complete$/)
  await inputs.nth(1).setInputFiles(files.png())
  expect.soft((await done2).status()).toBeLessThan(300)
  await expect.soft(page.locator('img').first()).toBeVisible()

  const res = waitApi(page, 'PUT', /\/setup\/step\/logos$/)
  await submit(page, 'Salvar e continuar').click()
  const r = await res
  expect(r.status()).toBeLessThan(300)
  const body = typed<Record<string, unknown>>(
    JSON.parse(r.request().postData() ?? '{}'),
  )
  expect.soft(body.LOGO_SMALL_URL, 'LOGO_SMALL_URL').toBeTruthy()
  expect.soft(body.LOGO_LARGE_URL, 'LOGO_LARGE_URL').toBeTruthy()
  await expectToast(page, 'success', 'Etapa concluída')
  await expect(page).toHaveURL(/\/setup\/upload/)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-SETUP-067 F-SETUP-068 F-SETUP-069 F-SETUP-070 F-SETUP-071 F-SETUP-072 F-SETUP-073 F-SETUP-074
test('SETUP-07 Uploads step', async ({ page, errors }) => {
  await restoreMaster(page)
  await openStep(page, 'upload')
  await expect(page.getByText('Configurações de Upload')).toBeVisible()
  const size = page.locator('#FILE_UPLOAD_MAX_SIZE')
  await expect.soft(size).toHaveValue('10485760')
  await expect.soft(page.getByText('Em bytes: 10,0 MB')).toBeVisible()
  await expect
    .soft(page.locator('#FILE_UPLOAD_MAX_FILES_PER_UPLOAD'))
    .toHaveValue('10')
  await expect
    .soft(page.locator('#FILE_UPLOAD_ACCEPTED'))
    .toHaveValue('jpg;jpeg;png;pdf')

  await size.fill('2048')
  await expect.soft(page.getByText('Em bytes: 2,0 KB')).toBeVisible()
  // Empty: the form schema (required/min) blocks.
  const puts = countRequests(page, 'PUT', /\/setup\/step\/upload$/)
  await size.fill('')
  await submit(page, 'Salvar e continuar').click()
  expect.soft(puts(), 'tamanho vazio nao pode requisitar').toBe(0)

  await size.fill('10485760')
  await page
    .locator('#FILE_UPLOAD_ACCEPTED')
    .fill('jpg;jpeg;png;pdf;csv;xlsx;zip;bin;txt;yaml;json')
  const res = waitApi(page, 'PUT', /\/setup\/step\/upload$/)
  await submit(page, 'Salvar e continuar').click()
  const r = await res
  expect(r.status()).toBeLessThan(300)
  expect.soft(JSON.parse(r.request().postData() ?? '{}')).toMatchObject({
    FILE_UPLOAD_MAX_SIZE: 10485760,
    FILE_UPLOAD_MAX_FILES_PER_UPLOAD: 10,
  })
  await expectToast(page, 'success', 'Etapa concluída')
  await expect(page).toHaveURL(/\/setup\/paging/)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-SETUP-075 F-SETUP-076 F-SETUP-077 F-SETUP-078 F-SETUP-079
test('SETUP-08 Pagination step', async ({ page, errors }) => {
  await restoreMaster(page)
  await openStep(page, 'paging')
  await expect(
    page.getByText(
      'Configure o número padrão de itens por página nas listagens',
    ),
  ).toBeVisible()
  const sel = page.locator('#PAGINATION_PER_PAGE')
  await expect.soft(sel).toContainText('20')
  await sel.click()
  for (const n of ['10', '20', '30', '40', '50'])
    await expect
      .soft(page.getByRole('option', { name: n, exact: true }))
      .toBeVisible()
  await page.getByRole('option', { name: '10', exact: true }).click()
  const res = waitApi(page, 'PUT', /\/setup\/step\/paging$/)
  await submit(page, 'Salvar e continuar').click()
  const r = await res
  expect(r.status()).toBeLessThan(300)
  expect
    .soft(
      typed<Record<string, unknown>>(JSON.parse(r.request().postData() ?? '{}'))
        .PAGINATION_PER_PAGE,
    )
    .toBe(10)
  await expectToast(page, 'success', 'Etapa concluída')
  await expect(page).toHaveURL(/\/setup\/email/)
  expect.soft(errors.unexpected()).toEqual([])
})

// covers: F-SETUP-080 F-SETUP-081 F-SETUP-082 F-SETUP-083 F-SETUP-084 F-SETUP-085 F-SETUP-086 F-SETUP-087
// covers: F-SETUP-088 F-SETUP-089 F-SETUP-090 F-SETUP-091 F-SETUP-001 F-SETUP-010
test('SETUP-09 Email step and completion', async ({ page, errors }) => {
  await restoreMaster(page)
  await openStep(page, 'email')
  await expect(page.getByText('Configuração de Email')).toBeVisible()
  await page.locator('#EMAIL_PROVIDER_HOST').fill('smtp.e2e.local')
  await page.locator('#EMAIL_PROVIDER_PORT').fill('587')
  await page.locator('#EMAIL_PROVIDER_USER').fill('usuario@e2e.local')
  await page.locator('#EMAIL_PROVIDER_PASSWORD').fill('segredo')
  await page.getByRole('button', { name: 'Mostrar/ocultar senha' }).click()
  await expect
    .soft(page.locator('#EMAIL_PROVIDER_PASSWORD'))
    .toHaveAttribute('type', 'text')
  await page.locator('#EMAIL_PROVIDER_FROM').fill('noreply@e2e.local')
  await expect.soft(submit(page, 'Salvar e concluir')).toBeEnabled()

  // Script path: Skip (body {}).
  const res = waitApi(page, 'PUT', /\/setup\/step\/email$/)
  await submit(page, 'Pular').click()
  const r = await res
  expect(r.status()).toBeLessThan(300)
  expect.soft(JSON.parse(r.request().postData() ?? '{}')).toEqual({})
  await expectToast(page, 'success', 'Setup concluído')
  // The admin step opened a MASTER session: `/` redirects to the home route.
  await expect(page).not.toHaveURL(/\/setup/)
  await expect.soft(page.getByTestId('app-sidebar')).toBeVisible()
  // Read in the same document: `unlock` is an init script that rewrites the secret on every load,
  // so after the `goto` below it would always be there.
  const left = await page.evaluate(() =>
    sessionStorage.getItem('lcjs:setup-secret'),
  )
  expect
    .soft(left, 'segredo do setup continua no sessionStorage depois do fim')
    .toBeNull()

  await page.goto('/setup')
  await expect
    .soft(page, '/setup depois de concluido volta para /')
    .not.toHaveURL(/\/setup/)
  writeFileSync(
    'e2e/results/setup-done.json',
    JSON.stringify({ driver: DRIVER, at: new Date().toISOString() }),
  )
  expect.soft(errors.unexpected()).toEqual([])
})
