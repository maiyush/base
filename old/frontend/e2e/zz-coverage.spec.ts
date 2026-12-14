import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

import { uncovered } from './support/coverage-gaps'
import type { Seen } from './support/coverage-gaps'
import { inventory } from './support/inventory'
import { typed } from './support/narrow'

const COVERAGE = 'e2e/results/ui-coverage.jsonl'
let coverage = ''
if (existsSync(COVERAGE)) coverage = readFileSync(COVERAGE, 'utf8')
const seen = typed<Array<Seen>>(
  coverage
    .split('\n')
    .filter(Boolean)
    .map((l): unknown => JSON.parse(l)),
)

// The only accepted way to leave something out: here, with the reason, and listed in the report.
const EXCEPTIONS: Record<string, string> = {
  // 'sheet|Configurar integracao S3': 'sem bucket S3 no ambiente',
  // Template literal titles: the inventory pattern requires the source text ("?`}"). Exercised; the
  // rendered title is in ui-coverage.jsonl.
  'alert-dialog|{`Excluir ${deleteTargetLabel}?`}':
    'titulo dinamico; exercitado em VIEW-CALENDAR-02a ("Excluir "Evento..."?")',
  'alert-dialog|{`Restaurar o campo ${resolveFieldLabel(field)}?`}':
    'titulo dinamico; exercitado em FLD-04 ("Restaurar o campo ...?")',
  'alert-dialog|{`Remover o item ${(index + 1).toString()}?`}':
    'titulo dinamico; exercitado em ROW-03e ("Remover o item 1?")',
  'alert-dialog|{`Excluir ${deleteChannelTitle}?`}':
    'titulo dinamico; exercitado em VIEW-FORUM-01c ("Excluir Canal...?")',
  'dialog|{((): React.ReactNode => { if (fields.title) { return ( handleStartEditingField(fields.title!.slug)} > {title} ); } return title; })()}':
    'titulo e o JSX do campo titulo do card; o dialog do card e exercitado em VIEW-KANBAN-04',
  // Labels with an HTML entity: the pattern keeps literal &lsquo;/&rsquo;; exercised in EXT-02a.
  'campo|Slug do campo &lsquo;Válido a partir&rsquo;':
    'entidade HTML no rotulo; exercitado em EXT-02a',
  'campo|Slug do campo &lsquo;Válido até&rsquo;':
    'entidade HTML no rotulo; exercitado em EXT-02a',
  // No control to exercise.
  'campo|Slug (identificador)':
    'input disabled/readOnly por desenho (group-fields-update.tsx:61-67); GRP-02 confere o valor',
  'campo|Campo Específico':
    'rotulo so existe no esqueleto de carregamento; MENU-02 confere o esqueleto',
  // Legacy URLs that only redirect (beforeLoad redirect): the document request is answered with the redirect, so the
  // recorder (framenavigated) only sees the destination. The redirect itself is asserted in auth-routes.spec.ts.
  'rota|/users/create': 'so redireciona para /users/new; AUTH-ROUTES confere',
  'rota|/groups/create': 'so redireciona para /groups/new; AUTH-ROUTES confere',
  'rota|/menus/create': 'so redireciona para /menus/new; AUTH-ROUTES confere',
  'rota|/tables/create':
    'so redireciona para /tables/new/blank; AUTH-ROUTES confere',
  'rota|/tables/$slug/field/create':
    'so redireciona para /field/new; AUTH-ROUTES confere',
  'rota|/tables/$slug/row':
    'URL antiga do registro, so redireciona; AUTH-ROUTES confere (?_id=&mode=)',
  'formulario|tree-add-node-form':
    'e um <div data-testid>, nao um <form>: nao ha submit para registrar',
  'formulario|bpm-form':
    'data-testid do page shell; o <form> real (bpm-process-form) e enviado em TOOL-06',
}

for (const kind of [
  'rota',
  'formulario',
  'dialog',
  'alert-dialog',
  'sheet',
  'campo',
]) {
  test(`coverage: every ${kind} of the inventory was exercised`, () => {
    const faltando = uncovered(kind, seen, EXCEPTIONS)
    expect.soft(faltando, faltando.join('\n')).toEqual([])
  })
}

test('coverage: every form without an id was cited in a test', () => {
  const walk = (d: string): Array<string> =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) => {
      if (e.isDirectory()) return walk(join(d, e.name))
      return [join(d, e.name)]
    })
  const specs = walk(import.meta.dirname)
    .filter((f) => f.endsWith('.ts'))
    .map((f) => readFileSync(f, 'utf8'))
    .join('\n')
  const withoutTest = inventory()
    .filter((i) => i.kind === 'formulario-sem-id')
    .map((i) => i.name)
    .filter((file) => !specs.includes(file.replace(/^src\//, '')))
  expect.soft(withoutTest, withoutTest.join('\n')).toEqual([])
})

test('coverage: every TEST-PLAN.md map item is cited by a test', () => {
  const mapa = readFileSync(
    join(import.meta.dirname, '..', '..', 'docs', 'TEST-PLAN.md'),
    'utf8',
  )
  const ids = [
    ...new Set(
      [...mapa.matchAll(/\bF-[A-Z]+(?:-[A-Z]+)*-\d{3}\b/g)].map((m) => m[0]),
    ),
  ]
  const walk = (d: string): Array<string> =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) => {
      if (e.isDirectory()) return walk(join(d, e.name))
      return [join(d, e.name)]
    })
  const specs = walk(import.meta.dirname)
    .filter((f) => f.endsWith('.ts'))
    .map((f) => readFileSync(f, 'utf8'))
    .join('\n')
  const withoutTest = ids.filter((id) => !specs.includes(id))
  expect
    .soft(
      withoutTest,
      `${withoutTest.length} itens do mapa sem teste:\n${withoutTest.join('\n')}`,
    )
    .toEqual([])
})

test('coverage: every script flow has a test', () => {
  const roteiro = readFileSync(
    join(import.meta.dirname, '..', '..', 'docs', 'USER-FLOWS.md'),
    'utf8',
  )
  const ids = [
    ...roteiro.matchAll(/^##### ([A-Z]+(?:-[A-Z]+)*-\d+[a-z]?)/gm),
  ].map((m) => m[1])
  const walk = (d: string): Array<string> =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) => {
      if (e.isDirectory()) return walk(join(d, e.name))
      return [join(d, e.name)]
    })
  const specs = walk(import.meta.dirname)
    .filter((f) => f.endsWith('.ts'))
    .map((f) => readFileSync(f, 'utf8'))
    .join('\n')
  expect(
    // The title opens with ' or ` (template literal titles such as SET-07 \`SET-07 without ... (${key})\`).
    ids.filter(
      (id) => !specs.includes(`'${id} `) && !specs.includes(`\`${id} `),
    ),
    'fluxo sem teste com o id no titulo',
  ).toEqual([])
})
