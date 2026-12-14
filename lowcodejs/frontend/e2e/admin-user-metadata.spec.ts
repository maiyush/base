import type { APIRequestContext } from '@playwright/test'

import { statePath } from './support/actors'
import { api, createTempUser, destroyUser } from './support/admin'
import type { TempUser } from './support/admin'
import { uiLogin } from './support/auth'
import { allowShellDups, expectToast, sidebarItem } from './support/base-ui'
import { resetRateLimit, uniq } from './support/env'
import { typed } from './support/narrow'
import { actorContext } from './support/session'
import { expect, test } from './support/test'

// Recarga dura derruba o socket no meio do handshake: ruido do navegador.

/**
 * Metadados do usuario (TASKS 12.2 a 12.4, decisao #64): o MASTER cria um
 * grupo com campos, preenche no usuario, ve no detalhe e o dono edita o campo
 * `selfEdit` no proprio perfil. Grupo e usuario descartaveis; nada do que ja
 * existe e alterado.
 */
test.use({ storageState: statePath('master') })

let master: APIRequestContext
let groupId: string | null = null
let groupName = ''
let user: TempUser | null = null

test.beforeEach(async ({ errors }) => {
  // A hard reload drops the socket in the middle of the handshake: browser noise.
  errors.allow({ kind: 'console', text: /WebSocket connection to .* failed/ })
  allowShellDups(errors)
  master = await api('master')
  groupName = `Dados ${uniq('')}`
})

test.afterEach(async () => {
  if (user) await destroyUser(master, user._id)
  if (groupId) await master.delete(`/user-metadata-groups/${groupId}`)
  user = null
  groupId = null
  await master.dispose()
})

test.describe('Metadados do usuario (UMD-*)', () => {
  test('UMD-01 MASTER cria o grupo e acrescenta os campos', async ({
    page,
  }) => {
    await page.goto('/user-metadata-groups')
    await expect(page.getByTestId('metadata-groups-page')).toBeVisible()
    await expect(sidebarItem(page, 'Metadados do usuário')).toBeVisible()

    await page.getByTestId('metadata-group-create-btn').click()
    await expect(page).toHaveURL(/\/user-metadata-groups\/new$/)
    await page.getByLabel('Nome do grupo').fill(groupName)
    await page.getByTestId('create-metadata-group-submit-btn').click()
    await expectToast(page, 'success', 'Grupo criado')

    // Depois de criar, a tela é a do detalhe: é lá que entram os campos.
    await expect(page).toHaveURL(/\/user-metadata-groups\/[a-f0-9]{24}$/)
    groupId = page.url().split('/').pop() ?? null

    await page.getByTestId('metadata-field-create-btn').click()
    const dialog = page.getByTestId('metadata-field-create-dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByLabel('Título exibido').fill('Departamento')
    await dialog.getByTestId('table-field-type-select').click()
    await page.getByRole('option', { name: 'Texto curto' }).click()
    await dialog.getByTestId('table-field-format-select').click()
    await page.getByRole('option', { name: 'Alfanumérico' }).click()
    await dialog.getByTestId('metadata-field-create-form-submit-btn').click()
    await expectToast(page, 'success', 'Campo criado')

    await expect(
      page.getByTestId('metadata-field-row-departamento'),
    ).toBeVisible()
  })

  test('UMD-02 o usuario nasce com o metadata preenchido e o detalhe o mostra', async ({
    page,
  }) => {
    const created = await master.post('/user-metadata-groups', {
      data: { name: groupName },
    })
    groupId = typed<{ _id: string }>(await created.json())._id
    await master.post(`/user-metadata-groups/${groupId}/fields`, {
      data: {
        name: 'Departamento',
        type: 'TEXT_SHORT',
        format: 'ALPHA_NUMERIC',
      },
    })

    const email = `${uniq('md')}@e2e-b.local`
    await page.goto('/users/new')
    // Required labels read "Nome (obrigatório)" (FieldRequiredMark, ui/field.tsx), so exact label
    // matches miss; the field ids and test ids are the handle (as in admin-users.spec.ts).
    const form = page.getByTestId('create-user-form')
    await form.locator('#name').fill('Com Metadados')
    await form.locator('#email').fill(email)
    await form.locator('#password').fill('Senha@Forte123')
    const set = page.locator('fieldset', { hasText: groupName })
    await expect(set).toBeVisible()
    await set.getByLabel('Departamento').fill('TI')
    await form.getByTestId('field-group-combobox').getByRole('combobox').click()
    await page.getByRole('option').first().click()
    await page.getByRole('button', { name: 'Criar' }).click()
    await expectToast(page, 'success', 'Usuário criado')

    const found = await master.get(`/users/paginated?search=${email}`)
    const body = typed<{ data: Array<{ _id: string }> }>(await found.json())
    const created2 = body.data[0]
    expect(created2).toBeDefined()
    user = {
      _id: created2?._id ?? '',
      name: 'Com Metadados',
      email,
      password: 'Senha@Forte123',
    }

    await page.goto(`/users/${user._id}`)
    await expect(page.getByTestId('user-detail-view')).toContainText(groupName)
    await expect(page.getByTestId('user-detail-view')).toContainText('TI')
  })

  test('UMD-03 o dono edita so o campo selfEdit no perfil', async ({
    browser,
  }) => {
    const created = await master.post('/user-metadata-groups', {
      data: { name: groupName },
    })
    groupId = typed<{ _id: string }>(await created.json())._id
    await master.post(`/user-metadata-groups/${groupId}/fields`, {
      data: {
        name: 'Ramal',
        type: 'TEXT_SHORT',
        format: 'ALPHA_NUMERIC',
        permissions: { selfEdit: true },
      },
    })
    await master.post(`/user-metadata-groups/${groupId}/fields`, {
      data: { name: 'Matricula', type: 'TEXT_SHORT', format: 'ALPHA_NUMERIC' },
    })
    user = await createTempUser(master, 'umd')

    const { context, page: owner } = await actorContext(browser, 'anon')
    resetRateLimit()
    await uiLogin(owner, user.email, user.password)

    await owner.goto('/profile')
    await owner.getByTestId('profile-edit-btn').click()
    const form = owner.getByTestId('profile-update-form')
    await expect(form.getByLabel('Ramal')).toBeEnabled()
    await expect(form.getByLabel('Matricula')).toBeDisabled()
    await context.close()
  })
})
