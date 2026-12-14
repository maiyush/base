/**
 * Check of the workspace scope.
 *
 * Every scoped collection (`scoped: true` in `defineModel`) must have its
 * documents stamped with the workspace they belong to. A document with a
 * missing or null `workspace` only shows up for whoever enters the **installation** — and
 * the installation stopped being a navigation target after migration 36.
 *
 * It exists because this failure is silent and has already happened: migration 37 stamped
 * ten collections by hand, `error-logs` was left out, and 42 existed **only** to
 * repair it. A new model with the plugin falls into the same hole without warning; here it
 * shows up.
 *
 * After the conversion, `workspace: null` fails on every scoped collection,
 * except those in `INSTALLATION_PLANE_WRITES`: the installation plane writes those
 * on purpose, and in them only the document from before the conversion is enforced.
 *
 *   pnpm scope:check
 */
import 'reflect-metadata'

import { readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'

import { ModelRegistry } from '#core/define-model'
import { Database } from '#repositories/shared/database'

import { FindFiles } from './lib/find-files'

// A CLI script writes to the terminal streams, never `console` (tooling.md §4.1).
function writeOut(text: string): void {
  process.stdout.write(`${text}\n`)
}

function writeErr(text: string): void {
  process.stderr.write(`${text}\n`)
}

type Unstamped = { collection: string; count: number }

/**
 * Models that do **not** take the plugin, and why. An explicit list on purpose: the
 * absence of the plugin becomes a recorded decision, not an oversight.
 */
// Keyed by the path relative to the backend, and not by the basename: the sweep
// covers `app/extensions`, and any extension's `user.model.ts` inherited
// the exemption of `app/models/user.ts` just for having the same name.
const GLOBAL_BY_DESIGN: Readonly<Record<string, string>> = {
  'app/models/workspace.ts': 'e o que define o escopo',
  'app/models/permission.ts': 'catalogo de permissao, semeado uma vez',
  'app/models/extension.ts':
    'catalogo da instalacao; o estado por ambiente vive em extension-workspace-state',
  'app/models/validation-token.ts':
    'pre-autenticacao: nasce e morre em rota publica, sem plano a escolher (ADR 0004)',
  'app/models/user-metadata-group.ts':
    'estende o usuario, que vive na instalacao: a definicao e unica para todos os ambientes (decisao #64)',

  // The ones below stayed hidden while the check looked for the string
  // `workspaceScope` instead of the declaration: all of them **cited** the plugin in a
  // comment explaining why they do not apply it. The full reason is in the
  // header of each file; here is the summary.
  'app/models/setting.ts':
    'carrega o proprio campo `workspace` e filtra a mao; `workspace: null` e o Setting da instalacao',
  'app/models/user.ts':
    'conta vive na instalacao; e a membership que a liga a um ambiente, e login/cadastro/setup rodam sem escopo',
  'app/models/workspace-member.ts':
    'e a tabela que **define** a participacao; filtrar por plano seria circular',
  'app/extensions/core/tools/installation-import/models/import-plan.ts':
    'recortado pelo `targetWorkspace` gravado na criacao; a conexao que ele referencia e escopada',
}

/**
 * Models without scope and without a decision, with the task that fixes each one. The list is
 * **empty**, and that is the point: a new model without `scoped: true` and without an entry in
 * `GLOBAL_BY_DESIGN` fails the check instead of only warning.
 */
const PENDING_SCOPE: Readonly<Record<string, string>> = {}

/**
 * Scoped collections the installation plane writes with `workspace: null`
 * on purpose, after the conversion, and where. Outside these, every scoped
 * document is born from a request or job inside a workspace (the interface
 * always sends the active workspace after migration 36), and `null` is a regression.
 * A list built from the code; a new collection goes in here only with its writer.
 */
const INSTALLATION_PLANE_WRITES: Readonly<Record<string, string>> = {
  logs: 'auditoria de acao de instancia sem ambiente (login, setup): `app/hooks/logger/logger.service.ts`, `runInInstallationScope`',
  error_logs:
    'erro de request sem ambiente (login, setup), gravado no plano da request: `app/hooks/error-log/error-log.service.ts`',
  storage:
    'ativo de marca da instalacao (logo, fundo do login) por `staticName`: `app/features/workspace/files/create/create.use-case.ts`',
}

/** The `scoped: true` of a `defineModel`. */
const DECLARES_SCOPED = /defineModel\s*<[^]*?scoped:\s*true\b/
const DECLARES_MODEL = /defineModel\s*</

/** What the declaration check says about one model file. */
export type DeclarationOutcome =
  'not-a-model' | 'scoped' | 'global-by-design' | 'pending' | 'missing'

export class ScopeCheck {
  /** Every model of the repository: `app/models/*.ts` and the extensions' `<id>/models/` (or `*.model.ts`). */
  static async modelFiles(): Promise<string[]> {
    const roots = ['app/models', 'app/extensions']
    const files: string[] = []

    for (const root of roots) {
      const found = await FindFiles.findFiles(
        join(process.cwd(), root),
        (name) => {
          if (root === 'app/models') {
            return (
              name.endsWith('.ts') &&
              name !== '_shared.ts' &&
              !name.endsWith('.spec.ts')
            )
          }
          return name.endsWith('.ts') && !name.endsWith('.spec.ts')
        },
      )
      for (const file of found) {
        const path = relative(process.cwd(), file)
        // An extension keeps its models in `<id>/models/` (`architecture.md`
        // §3.1); the `*.model.ts` beside the code is the older form.
        if (
          root === 'app/extensions' &&
          !path.includes('/models/') &&
          !path.endsWith('.model.ts')
        )
          continue
        files.push(path)
      }
    }

    return files.sort()
  }

  /**
   * Every definition of the repository, read from the **filesystem**.
   *
   * The registry (`MODEL_REGISTRY`) only knows what was imported, and a script
   * does not import the whole graph; the extension models would be invisible, which
   * is exactly the hole `passwords` and the other four went through.
   */
  static declarationOutcome(file: string, source: string): DeclarationOutcome {
    if (!DECLARES_MODEL.test(source)) return 'not-a-model'
    // `scoped: true` in the definition, and not the mere mention of the word: the first
    // version looked for the plugin string, and `app/models/workspace-member.ts`
    // passed by **citing** the plugin in a comment. A check that accepts a
    // comment as if it were code is worse than no check.
    if (DECLARES_SCOPED.test(source)) return 'scoped'
    if (file in GLOBAL_BY_DESIGN) return 'global-by-design'
    if (file in PENDING_SCOPE) return 'pending'
    return 'missing'
  }

  /**
   * The filter of the document without a workspace that fails. In the
   * `INSTALLATION_PLANE_WRITES` collections, only the one before the conversion (`convertedAt`, the
   * default workspace's `createdAt`); in the others, every `null`.
   */
  static unstampedFilter(
    collection: string,
    convertedAt: unknown,
  ): Record<string, unknown> {
    if (!(collection in INSTALLATION_PLANE_WRITES)) return { workspace: null }
    return { workspace: null, createdAt: { $lt: convertedAt } }
  }

  static async declarationCheck(files: ReadonlyArray<string>): Promise<number> {
    const missing: string[] = []
    const pending: string[] = []

    for (const file of files) {
      const source = await readFile(join(process.cwd(), file), 'utf-8')
      const outcome = ScopeCheck.declarationOutcome(file, source)
      if (outcome === 'pending') {
        pending.push(`  · ${file} — ${PENDING_SCOPE[file]}`)
        continue
      }
      if (outcome === 'missing') missing.push(`  ✗ ${file}`)
    }

    writeOut(`✓ [scope] ${files.length} model(s) inspecionado(s) no filesystem`)

    if (pending.length > 0) {
      writeOut('\n[scope] Sem escopo, com correcao ja planejada:')
      for (const line of pending) writeOut(line)
    }

    if (missing.length === 0) return 0

    writeErr(
      '\nModel sem `scoped: true` e sem decisao registrada — o dado dele fica ' +
        'global para a instalacao inteira:',
    )
    for (const line of missing) writeErr(line)
    writeErr(
      '\nDeclare `scoped: true` no `defineModel` ou registre em `GLOBAL_BY_DESIGN` ' +
        'com a razao. Ver `app/core/define-model.ts`.',
    )

    return 1
  }

  static async main(): Promise<void> {
    const files = await ScopeCheck.modelFiles()

    // A **declaration** check: it needs no database, and runs first.
    const declarationFailures = await ScopeCheck.declarationCheck(files)
    if (declarationFailures > 0) process.exit(1)

    // Importing each model is what fills the definition registry.
    for (const file of files) await import(join(process.cwd(), file))

    await Database.openStandaloneClientFromEnv()
    // A `finally` closes the connection on every path — throwing after `open`
    // left the client open and the process hanging.
    let failed: boolean
    try {
      failed = await ScopeCheck.inspect()
    } finally {
      await Database.closeStandaloneClient()
    }
    if (failed) process.exit(1)
  }

  /** `true` when there is a document without a workspace. */
  static async inspect(): Promise<boolean> {
    // The default only exists after the Setup Wizard (or migration 36). Without it,
    // `workspace: null` is still the correct state of everything.
    const defaultWorkspace = await Database.systemDb()
      .collection('workspaces')
      .findOne({ isDefault: true, trashed: false })

    const collections = ModelRegistry.scopedCollections()
    writeOut(`✓ [scope] ${collections.length} collection(s) escopada(s)`)

    if (!defaultWorkspace) {
      writeOut('[scope] Sem ambiente padrão: nada a carimbar ainda.')
      return false
    }

    const unstamped: Unstamped[] = []

    for (const collection of collections) {
      if (NOT_SCOPED_BY_DESIGN.has(collection)) continue

      // `workspace: null` is only legitimate where the installation plane writes on
      // purpose (`INSTALLATION_PLANE_WRITES`); there what fails is the
      // document from before the conversion itself, the hole migration 42
      // repaired by hand. In the others, every `null` fails: the date-only filter
      // let through the new document written without a workspace (F8-12).
      const count = await Database.systemDb()
        .collection(collection)
        .countDocuments(
          ScopeCheck.unstampedFilter(collection, defaultWorkspace.createdAt),
        )

      if (count > 0) unstamped.push({ collection, count })
    }

    if (unstamped.length === 0) {
      writeOut('\nTodo documento escopado tem ambiente.')
      return false
    }

    writeErr('\nDocumento(s) sem ambiente — invisíveis fora da instalação:')
    for (const item of unstamped) {
      writeErr(`  ✗ ${item.collection}: ${item.count}`)
    }
    writeErr(
      '\nUma migration precisa carimbá-los, no molde da 37 ' +
        '(database/migrations/37-migrate-default-workspace-scope.ts).',
    )

    return true
  }
}

/**
 * `user-groups` is left out, as in migration 37: the installation group is what
 * sustains instance authority (`instanceClosure`), and stamping it would take
 * the super admin offline. Migration 38 **copies** the groups into the workspace.
 */
const NOT_SCOPED_BY_DESIGN: ReadonlySet<string> = new Set(['user-groups'])

// Only as the entry point: the unit spec imports the class without running it.
if (import.meta.main) await ScopeCheck.main()
