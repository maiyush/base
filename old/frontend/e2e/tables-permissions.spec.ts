import { ACTORS, statePath } from './support/actors'
import type { ActorKey } from './support/actors'
import { apiAsActor, master, seed } from './support/api'
import { waitHydrated } from './support/auth'
import { allowShellDups, expectScreenSettled } from './support/base-ui'
import { defined } from './support/narrow'
import { allowSessionSwitchNoise } from './support/session'
import {
  MEMBERS_SLUG,
  observeUi,
  probe,
  restoreRowIfEdited,
} from './support/tables'
import type { Access, Action, Probe, Ui } from './support/tables'
import { expect, test } from './support/test'

// Duplicate shell requests (menu, workspaces, notifications...) and the uncontrolled Select warning:
// findings measured in tests/cross; here they are noise for the test measuring its own flow.
test.beforeEach(({ errors }) => {
  allowShellDups(errors)
  allowSessionSwitchNoise(errors)
})

/**
 * TBL-08 (docs/USER-FLOWS.md 2.12) — effective permissions per table role on `e2e-membros`
 * (Private + OWNER/ADMIN/EDITOR/CONTRIBUTOR/VIEWER members). READ ONLY on the fixture: the screen is
 * observed per actor (what shows) and the API is probed with requests that do not write when
 * allowed (invalid body -> 400; unknown id -> 404), so that 403 = denied. The only
 * probe that writes if allowed (trashing someone else's record) is undone right away.
 * Expected: `TABLE_PROFILE_MATRIX` (shared/src/records/table.ts) crossed with the account's group
 * capability (DECISIONS #65, 7922c4b91): every `t-*` actor is REGISTERED, which has no UPDATE_ROW
 * nor REMOVE_ROW, so a collaborator profile does not grant them (PermissionService.checkTableAccess).
 */

const ACTIONS: ReadonlyArray<Action> = [
  'VIEW_ROW',
  'CREATE_ROW',
  'UPDATE_ROW_ALHEIO',
  'REMOVE_ROW',
  'CREATE_FIELD',
  'UPDATE_TABLE',
]

const EXPECTED: Partial<Record<ActorKey, Record<Action, Access>>> = {
  't-owner': {
    VIEW_ROW: 'ALLOW',
    CREATE_ROW: 'ALLOW',
    UPDATE_ROW_ALHEIO: 'ALLOW',
    REMOVE_ROW: 'ALLOW',
    CREATE_FIELD: 'ALLOW',
    UPDATE_TABLE: 'ALLOW',
  },
  't-admin': {
    VIEW_ROW: 'ALLOW',
    CREATE_ROW: 'ALLOW',
    UPDATE_ROW_ALHEIO: 'ALLOW',
    REMOVE_ROW: 'ALLOW',
    CREATE_FIELD: 'ALLOW',
    UPDATE_TABLE: 'DENY',
  },
  't-editor': {
    VIEW_ROW: 'ALLOW',
    CREATE_ROW: 'ALLOW',
    // REGISTERED invited as EDITOR "só cria e lê" (DECISIONS #65).
    UPDATE_ROW_ALHEIO: 'DENY',
    REMOVE_ROW: 'DENY',
    CREATE_FIELD: 'DENY',
    UPDATE_TABLE: 'DENY',
  },
  't-contrib': {
    VIEW_ROW: 'ALLOW',
    CREATE_ROW: 'ALLOW',
    UPDATE_ROW_ALHEIO: 'DENY',
    // OWN in the matrix, but the REGISTERED group lacks REMOVE_ROW (DECISIONS #65).
    REMOVE_ROW: 'DENY',
    CREATE_FIELD: 'DENY',
    UPDATE_TABLE: 'DENY',
  },
  't-viewer': {
    VIEW_ROW: 'ALLOW',
    CREATE_ROW: 'DENY',
    UPDATE_ROW_ALHEIO: 'DENY',
    REMOVE_ROW: 'DENY',
    CREATE_FIELD: 'DENY',
    UPDATE_TABLE: 'DENY',
  },
  registered: {
    VIEW_ROW: 'DENY',
    CREATE_ROW: 'DENY',
    UPDATE_ROW_ALHEIO: 'DENY',
    REMOVE_ROW: 'DENY',
    CREATE_FIELD: 'DENY',
    UPDATE_TABLE: 'DENY',
  },
}

// covers: F-TCFG-004 F-FLD-004
test('TBL-08 observed permission matrix per role on e2e-membros (UI x API x expected)', async ({
  browser,
}, testInfo) => {
  test.setTimeout(300_000)
  const s = seed()
  const masterApi = await master()
  const masterRow = s.tables['e2e-membros']?.rows?.[0]
  expect(masterRow, 'semeadura sem registros em e2e-membros').toBeTruthy()
  const matrix: Record<
    string,
    {
      ui: Ui
      api: Partial<Record<Action, Probe>>
      expected: Record<Action, Access>
    }
  > = {}
  for (const key of ACTORS.map((a) => a.key).filter((k) => EXPECTED[k])) {
    const api = await apiAsActor(key)
    matrix[key] = {
      ui: await observeUi(browser, key),
      api: await probe(api, masterApi, defined(masterRow)),
      expected: defined(EXPECTED[key]),
    }
    await api.dispose()
  }
  await testInfo.attach('matriz-tbl-08.json', {
    body: JSON.stringify(matrix, null, 2),
    contentType: 'application/json',
  })

  for (const [key, m] of Object.entries(matrix)) {
    // API x role documentation.
    for (const a of ACTIONS)
      expect
        .soft(
          m.api[a]?.access,
          `${key} ${a}: API ${m.api[a]?.status} ${m.api[a]?.code ?? ''}`,
        )
        .toBe(m.expected[a])
    // Minimal rule: no visible button that ends in 403. Each rule is an
    // implication ("visible button => API allows"), read as `!button || allows`.
    expect
      .soft(
        !m.ui.registroBtn || m.api.CREATE_ROW?.access === 'ALLOW',
        `${key}: "Registro" visivel e a API nega (${m.api.CREATE_ROW?.access})`,
      )
      .toBe(true)
    expect
      .soft(
        !m.ui.novoCampo || m.api.CREATE_FIELD?.access === 'ALLOW',
        `${key}: "Novo campo" visivel e a API nega (${m.api.CREATE_FIELD?.access})`,
      )
      .toBe(true)
    expect
      .soft(
        !m.ui.editarTabela || m.api.UPDATE_TABLE?.access === 'ALLOW',
        `${key}: "Editar tabela" visivel e a API nega (${m.api.UPDATE_TABLE?.access})`,
      )
      .toBe(true)
    expect
      .soft(
        !m.ui.lixeiraBtn ||
          m.api.UPDATE_ROW_ALHEIO?.access === 'ALLOW' ||
          key === 't-contrib',
        `${key}: lixeira visivel sem UPDATE_ROW`,
      )
      .toBe(true)
    // And the opposite: what the API allows the screen offers ("API allows => screen offers").
    expect
      .soft(
        m.api.CREATE_ROW?.access !== 'ALLOW' || m.ui.registroBtn,
        `${key}: pode criar registro e a tela nao oferece`,
      )
      .toBe(true)
    expect
      .soft(
        m.api.CREATE_FIELD?.access !== 'ALLOW' || m.ui.novoCampo,
        `${key}: pode criar campo e a tela nao oferece`,
      )
      .toBe(true)
    expect
      .soft(
        m.api.UPDATE_TABLE?.access !== 'ALLOW' || m.ui.editarTabela,
        `${key}: pode editar a tabela e a tela nao oferece`,
      )
      .toBe(true)
    expect
      .soft(
        m.api.VIEW_ROW?.access !== 'ALLOW' || m.ui.rowsVisible,
        `${key}: ve registros pela API e nao na tela`,
      )
      .toBe(true)
  }
  // Non-member: "Acesso negado"/"Esta tabela é privada", without records.
  expect.soft(matrix.registered?.ui.rowsVisible).toBe(false)
  expect
    .soft(
      matrix.registered?.ui.privadaMsg,
      'registered nao membro sem mensagem de acesso negado',
    )
    .toBe(true)
  // Contributor on someone else's row: 403. OWN_ROW_ONLY needs the group to hold UPDATE_ROW;
  // REGISTERED does not, so the middleware refuses first with INSUFFICIENT_PERMISSIONS (DECISIONS #65).
  expect
    .soft(matrix['t-contrib']?.api.UPDATE_ROW_ALHEIO?.code)
    .toBe('INSUFFICIENT_PERMISSIONS')
  await masterApi.dispose()
})

test('TBL-08a contributor trying to edit a record of another user through the screen gets a message (not a mute 403)', async ({
  browser,
}) => {
  const s = seed()
  const row = s.tables['e2e-membros']?.rows?.[0]
  const ctx = await browser.newContext({ storageState: statePath('t-contrib') })
  const page = await ctx.newPage()
  const masterApi = await master()
  const forbidden: Array<number> = []
  let didType = false
  page.on('response', (r) => {
    if (r.status() === 403) forbidden.push(r.status())
  })
  try {
    await page.goto(`/tables/${MEMBERS_SLUG}/${row}`)
    await waitHydrated(page)
    // Only the record "Titulo" field (never the header global search).
    await page
      .getByText('Membro 1')
      .first()
      .waitFor({ timeout: 30_000 })
      .catch(() => null)
    // Anchor: the record screen done loading (no skeleton, no spinner) before reading
    // whether the field is editable.
    await expectScreenSettled(page, 'registro alheio')
    const editable = page.getByLabel(/^Titulo/).first()
    const canType = await editable.isEditable().catch(() => false)
    test.skip(
      !canType,
      'campo do registro alheio bloqueado para o colaborador: nada a digitar',
    )
    await editable.click()
    await page.keyboard.type(' x')
    didType = true
    await page.keyboard.press('Tab')
    // eslint-disable-next-line playwright/no-wait-for-timeout -- fixed wait not yet replaced by an event anchor
    await page.waitForTimeout(2500)
    expect
      .soft(
        (forbidden.length === 0 && 'editou') || 'negado',
        'tela deixou o colaborador digitar num registro alheio',
      )
      .toBe('negado')
    // Without 403 (the edit went through, measured above) there is no rejection to show.
    test.skip(forbidden.length === 0, 'nenhum 403: nao ha mensagem a conferir')
    const msg = page
      .locator('[data-sonner-toast]', {
        hasText: /permiss|negad|próprio|seus registros/i,
      })
      .first()
      .or(page.getByTestId('access-denied-page'))
    await expect
      .soft(
        msg,
        'colaborador recebeu 403 sem mensagem ao editar registro alheio',
      )
      .toBeVisible()
  } finally {
    await ctx.close()
    // Protects the fixture: if the edit went through, restores the original title.
    await restoreRowIfEdited(masterApi, row, didType && forbidden.length === 0)
  }
})
