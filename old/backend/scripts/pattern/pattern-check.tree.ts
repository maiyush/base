import { posix } from 'node:path'

import {
  PatternCheckSupport,
  FEATURES,
  REQUIRED_DIRECTORIES,
  REQUIRED_FILES,
  ROOT_TREE,
  EXCEPTION_FILES,
  KEBAB_SEGMENT,
  KEBAB_FILE,
  SPEC,
  SOFT_DELETE_FILTER,
  FRONTEND,
  FRONTEND_HEALTH,
  BACKEND_HEALTH,
  HEALTH_PATH,
  BACKEND_HEALTH_ROUTE,
  ROUTE_ALIAS,
  PROBE_LINE,
  PROBE_URL,
  type Finding,
  type ActionPath,
} from './pattern-check.support'

/**
 * The tree and naming rules (`architecture.md` §6, `backend.md` §1.1, §3):
 * folder, required file, name derived from the path and the health check.
 */
export abstract class PatternCheckTree extends PatternCheckSupport {
  /**
   * `architecture.md` §7: a literal `GET /health-check` in both apps (the
   * frontend one is only checked when its tree was read), and no route,
   * `HEALTHCHECK` or compose `test:` probing another path.
   */
  protected healthCheck(): Finding[] {
    const findings: Finding[] = []
    const backend = this.byPath.get(BACKEND_HEALTH)
    if (backend && !BACKEND_HEALTH_ROUTE.test(backend.content)) {
      findings.push(
        this.finding(
          BACKEND_HEALTH,
          1,
          'health-check-route',
          'architecture.md §7',
          `o controller nao declara @GET com a url literal '${HEALTH_PATH}'`,
        ),
      )
    }
    const frontend = this.byPath.get(FRONTEND_HEALTH)
    const readFrontend = this.files.some((file) =>
      file.path.startsWith(FRONTEND),
    )
    if (
      readFrontend &&
      (!frontend || !frontend.content.includes(`'${HEALTH_PATH}'`))
    ) {
      findings.push(
        this.finding(
          FRONTEND_HEALTH,
          1,
          'health-check-route',
          'architecture.md §7',
          `frontend sem createFileRoute('${HEALTH_PATH}') em src/routes/health-check.ts`,
        ),
      )
    }

    for (const file of this.files) {
      if (SPEC.test(file.path) || /\.test\.tsx?$/.test(file.path)) continue
      this.stripComments(file.content)
        .split('\n')
        .forEach((line, index) => {
          const route = ROUTE_ALIAS.test(line)
          const probe = PROBE_LINE.test(line) && PROBE_URL.test(line)
          if (!route && !probe) return
          findings.push(
            this.finding(
              file.path,
              index + 1,
              'health-check-probe',
              'architecture.md §7',
              `sonda fora de ${HEALTH_PATH}; nenhum alias (/health, /healthz, /status, /ping, /)`,
            ),
          )
        })
    }
    return findings
  }

  /**
   * `architecture.md` §6: a config exception that exempts nothing fails. Without the
   * root list (outside version control) the root one is not checked.
   */
  protected unusedExceptions(): Finding[] {
    const unused: string[] = []
    for (const path of this.config.softDeleteExempt) {
      const file = this.byPath.get(path)
      if (!file || !SOFT_DELETE_FILTER.test(this.stripComments(file.content)))
        unused.push(path)
    }
    const declared = this.envKeys()
    for (const key of this.config.envOutsideReader) {
      if (!declared.has(key) || this.envReads().has(key)) unused.push(key)
    }
    if (this.rootEntries.length > 0) {
      const present = new Set(this.rootEntries)
      for (const { entry } of this.config.rootExceptions) {
        if (!present.has(entry) || ROOT_TREE.has(entry)) unused.push(entry)
      }
    }
    return unused.map((entry) =>
      this.finding(
        entry,
        1,
        'unused-exception',
        'architecture.md §6',
        `${entry} esta em pattern-check.config.ts e nao isenta nada: tire a excecao`,
      ),
    )
  }

  // ------------------------------------------------------------- arvore

  /** `backend.md` §1.1: a cross-cutting directory is born empty-but-present. */
  protected requiredTree(): Finding[] {
    const findings: Finding[] = []
    for (const dir of REQUIRED_DIRECTORIES) {
      if (this.directories.has(dir)) continue
      findings.push(
        this.finding(
          dir,
          1,
          'required-directory',
          'backend.md §1.1',
          `diretorio obrigatorio ausente: ${dir}/`,
        ),
      )
    }
    for (const required of REQUIRED_FILES) {
      if (required.anyOf.some((path) => this.byPath.has(path))) continue
      const [path] = required.anyOf
      findings.push(
        this.finding(
          path,
          1,
          'required-file',
          required.section,
          `arquivo obrigatorio ausente: ${required.anyOf.join(' ou ')}`,
        ),
      )
    }
    return findings
  }

  /** `backend.md` §1.1: `app/exceptions/` only holds `http.exception.ts` and `handler.ts`. */
  protected exceptionsFloor(): Finding[] {
    return this.files
      .filter(
        (file) =>
          posix.dirname(file.path) === 'app/exceptions' &&
          !SPEC.test(file.path) &&
          !EXCEPTION_FILES.has(posix.basename(file.path)),
      )
      .map((file) =>
        this.finding(
          file.path,
          1,
          'exceptions-outside-floor',
          'backend.md §1.1',
          'app/exceptions/ guarda so http.exception.ts e handler.ts',
        ),
      )
  }

  /**
   * `architecture.md` §3, `backend.md` §1.2 and §4.4: everything in `features/` is an action
   * in a folder (`<module>/<resource>/<action>/<action>.<role>.ts`), the resource's validator
   * in the resource folder, `_shared.<tema>.ts` in the module or at the root.
   */
  protected featureTree(): Finding[] {
    const findings: Finding[] = []
    for (const file of this.files) {
      if (!file.path.startsWith(FEATURES)) continue
      const parts = file.path.slice(FEATURES.length).split('/')
      const name = parts[parts.length - 1] ?? ''

      // `backend-fastify.md` §1: there is no `_shared.validator.ts`; a rule for 2+
      // resources is a function in `app/core/validator.ts`.
      if (
        name.endsWith('.validator.ts') &&
        !(parts.length === 3 && name === `${parts[1]}.validator.ts`)
      ) {
        findings.push(this.misplaced(file, name))
        continue
      }

      if (parts.length === 1) {
        // The health-check is infra without a module (`architecture.md` §7); the spec
        // stays beside it, like every action's (`architecture.md` §3).
        if (
          name === 'health-check.controller.ts' ||
          name === 'health-check.e2e.spec.ts' ||
          this.isSharedOrItsSpec(name)
        )
          continue
        findings.push(this.misplaced(file, name))
        continue
      }
      if (parts.length === 2) {
        if (this.isSharedOrItsSpec(name)) continue
        findings.push(this.misplaced(file, name))
        continue
      }
      if (parts.length === 3) {
        // `architecture.md` §3: the resource folder holds its validator, its
        // presenter and the refusal translator its actions share.
        if (name === `${parts[1]}.validator.ts`) continue
        if (this.isResourcePiece(parts[1] ?? '', name)) continue
        findings.push(this.misplaced(file, name))
        continue
      }

      const action = this.actionOf(file.path)
      if (!action) {
        findings.push(this.misplaced(file, name))
        continue
      }
      const allowed = ['controller', 'use-case', 'e2e.spec', 'unit.spec'].map(
        (role) => `${action.action}.${role}.ts`,
      )
      if (allowed.includes(action.file)) continue
      findings.push(
        this.finding(
          file.path,
          1,
          'file-repeats-action',
          'architecture.md §3',
          `na pasta da acao "${action.action}" so entram ${allowed.join(', ')}`,
        ),
      )
    }
    return findings
  }

  /** `backend.md` §1.2 and §7: every action folder has `<action>.e2e.spec.ts`. */
  protected actionSpecs(): Finding[] {
    const actions = new Map<string, ActionPath>()
    for (const file of this.files) {
      const action = this.actionOf(file.path)
      if (!action) continue
      if (!/\.(controller|use-case)\.ts$/.test(action.file)) continue
      actions.set(posix.dirname(file.path), action)
    }

    const findings: Finding[] = []
    for (const [dir, action] of actions) {
      const spec = `${dir}/${action.action}.e2e.spec.ts`
      if (this.byPath.has(spec)) continue
      findings.push(
        this.finding(
          spec,
          1,
          'action-spec',
          'backend.md §7',
          `acao sem spec: ${spec}`,
        ),
      )
    }
    return findings
  }

  /** `backend.md` §3: the controller and use-case class derives from the path. */
  protected classNames(): Finding[] {
    const findings: Finding[] = []
    for (const file of this.files) {
      const action = this.actionOf(file.path)
      if (!action) continue

      const role = this.roleOf(action)
      if (!role) continue

      const expected =
        this.pascal(action.module) +
        this.pascal(this.singular(action.resource)) +
        this.pascal(action.action) +
        role
      const declared = /export\s+default\s+class\s+(\w+)/.exec(file.content)
      if (declared?.[1] === expected) continue

      findings.push(
        this.finding(
          file.path,
          this.lineOf(file.content, declared?.index ?? 0),
          'class-from-path',
          'backend.md §3',
          `esperado "export default class ${expected}", encontrado "${declared?.[1] ?? 'nenhuma classe default'}"`,
        ),
      )
    }
    return findings
  }

  /**
   * `backend.md` §3: each `*Validator` and `*Payload` export of
   * `features/<module>/<resource>/<resource>.validator.ts` is named
   * `<Module><Resource><Action>`, the action being one of the resource's action
   * folders; a qualifier may follow it (`...LinkRequestPayload`).
   */
  protected validatorNames(): Finding[] {
    const actions = new Map<string, Set<string>>()
    for (const file of this.files) {
      const action = this.actionOf(file.path)
      if (!action) continue
      const key = `${action.module}/${action.resource}`
      const known = actions.get(key) ?? new Set<string>()
      known.add(this.pascal(action.action))
      actions.set(key, known)
    }

    const findings: Finding[] = []
    for (const file of this.files) {
      if (!file.path.startsWith(FEATURES)) continue
      const parts = file.path.slice(FEATURES.length).split('/')
      const [module, resource, name] = parts
      if (parts.length !== 3 || !module || !resource) continue
      if (name !== `${resource}.validator.ts`) continue

      const prefix = this.pascal(module) + this.pascal(this.singular(resource))
      const known = actions.get(`${module}/${resource}`) ?? new Set<string>()
      const exported =
        /^export\s+(?:const|type)\s+(\w+?(?:Validator|Payload))\b/gm

      for (const match of file.content.matchAll(exported)) {
        const declared = match[1] ?? ''
        let rest = ''
        if (declared.startsWith(prefix)) rest = declared.slice(prefix.length)
        if ([...known].some((action) => rest.startsWith(action))) continue

        findings.push(
          this.finding(
            file.path,
            this.lineOf(file.content, match.index),
            'validator-from-path',
            'backend.md §3',
            `esperado "${prefix}<Acao>Validator|Payload" com <Acao> de uma pasta de acao, encontrado "${declared}"`,
          ),
        )
      }
    }
    return findings
  }

  /**
   * `architecture.md` §3.3: what runs a migration or a remodel lives in
   * `database/runners/`, not beside the migrations it runs.
   */
  protected databaseRunners(): Finding[] {
    return this.files
      .filter(
        (file) =>
          file.path.startsWith('database/') &&
          file.path.endsWith('-runner.ts') &&
          !file.path.startsWith('database/runners/'),
      )
      .map((file) =>
        this.finding(
          file.path,
          1,
          'runner-outside-runners',
          'architecture.md §3.3',
          'runner de migration ou remodel mora em database/runners/',
        ),
      )
  }

  /** `architecture.md` §3: the backend root holds the tree and nothing else. */
  protected backendRoot(): Finding[] {
    const excepted = new Set(
      this.config.rootExceptions.map((exception) => exception.entry),
    )
    return this.rootEntries
      .filter((entry) => !ROOT_TREE.has(entry) && !excepted.has(entry))
      .map((entry) =>
        this.finding(
          entry,
          1,
          'root-outside-tree',
          'architecture.md §3',
          `${entry} na raiz do backend: mova para a casa da arvore ou registre a excecao em pattern-check.config.ts`,
        ),
      )
  }

  /** `architecture.md` §3 and `backend.md` §3: kebab-case with a role suffix. */
  protected fileNames(): Finding[] {
    const findings: Finding[] = []
    for (const file of this.files) {
      if (!file.path.startsWith('app/')) continue
      const parts = file.path.split('/')
      const name = parts[parts.length - 1] ?? ''
      const badDir = parts
        .slice(1, -1)
        .find((part) => !KEBAB_SEGMENT.test(part))

      if (badDir !== undefined || !KEBAB_FILE.test(name)) {
        findings.push(
          this.finding(
            file.path,
            1,
            'kebab-case',
            'architecture.md §3',
            'caminho fora de kebab-case',
          ),
        )
        continue
      }

      const role = this.expectedRole(parts, name)
      if (role !== null) {
        findings.push(
          this.finding(file.path, 1, 'role-suffix', 'backend.md §3', role),
        )
        continue
      }
      const suffix = this.suffixProblem(parts, name)
      if (suffix === null) continue
      findings.push(
        this.finding(
          file.path,
          1,
          'unlisted-suffix',
          'architecture.md §3',
          suffix,
        ),
      )
    }
    return findings
  }

  /** `architecture.md` §3 and `backend.md` §7: `tests/` only holds infrastructure. */
  protected testsFolder(): Finding[] {
    return this.files
      .filter((file) => file.path.startsWith('tests/') && SPEC.test(file.path))
      .map((file) =>
        this.finding(
          file.path,
          1,
          'misplaced-spec',
          'backend.md §7',
          'spec em tests/; ela fica ao lado do que cobre',
        ),
      )
  }
}
