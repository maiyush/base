import { posix } from 'node:path'

import {
  FEATURES,
  ENV_READER,
  ZOD_HOME,
  SCHEMA_SCOPE,
  SHARED_SRC,
  SHARED_TEST,
  RICH_TEXT_HOME,
  RICH_TEXT_PACKAGE,
  BARE_PACKAGE,
  CODE_ROOTS,
  SPEC,
  SOFT_DELETE_FILTER,
  SOFT_DELETE_HOMES,
  MINIO,
  MINIO_HOMES,
  LOOKUP,
  LOOKUP_HOME,
  EXTENSION_REPOSITORY,
  EXTENSION_MODEL,
  SHARED_IO,
  LEGACY_ACTOR,
  RUNTIME_TYPE_CHECK,
  type Finding,
  type ActionPath,
} from './pattern-check.support'
import { PatternCheckTree } from './pattern-check.tree'

export type {
  Finding,
  PatternConfig,
  SourceFile,
} from './pattern-check.support'

/**
 * The `pattern:check` rules (`_standards/backend.md` §10): what ESLint does not
 * reach because it depends on *where* the file is.
 *
 * Works over the already read file list (path relative to the backend
 * root, `/` separator, and the content). Does not touch disk: the spec builds the tree
 * in memory and checks each rule in isolation.
 */
export class PatternCheck extends PatternCheckTree {
  run(): Finding[] {
    return [
      ...this.requiredTree(),
      ...this.exceptionsFloor(),
      ...this.featureTree(),
      ...this.actionSpecs(),
      ...this.classNames(),
      ...this.validatorNames(),
      ...this.databaseRunners(),
      ...this.backendRoot(),
      ...this.fileNames(),
      ...this.schemaImports(),
      ...this.sharedPackages(),
      ...this.layerImports(),
      ...this.useCaseBody(),
      ...this.policyCalls(),
      ...this.softDelete(),
      ...this.legacyActor(),
      ...this.sharedPurity(),
      ...this.rawBodySpread(),
      ...this.runtimeTypeChecks(),
      ...this.environment(),
      ...this.testsFolder(),
      ...this.minioOnlyInTestInfra(),
      ...this.relationByIn(),
      ...this.healthCheck(),
      ...this.unusedExceptions(),
    ]
  }

  // ------------------------------------------------------------- imports

  /**
   * `architecture.md` §3 and §6, `DECISIONS.md` #241: nobody imports `zod` (nor a
   * subpath) except the configured `z` of `shared/src/validator.ts`, and nobody
   * imports `@vinejs/vine` at all (Fastify profile: VineJS is the Adonis backend's).
   */
  private schemaImports(): Finding[] {
    const findings: Finding[] = []
    const scope = this.files.filter(
      (file) =>
        CODE_ROOTS.some((root) => file.path.startsWith(root)) ||
        SCHEMA_SCOPE.some((root) => file.path.startsWith(root)),
    )
    for (const file of scope) {
      for (const spec of this.imports(file)) {
        const { specifier } = spec
        if (
          specifier === '@vinejs/vine' ||
          specifier.startsWith('@vinejs/vine/')
        ) {
          findings.push(
            this.finding(
              file.path,
              spec.line,
              'vine-banned',
              'tooling.md §0.1',
              `importa "${specifier}"; o schema e Zod (z de shared/src/validator.ts), VineJS so no backend Adonis`,
            ),
          )
          continue
        }
        if (file.path === ZOD_HOME) continue
        if (specifier !== 'zod' && !specifier.startsWith('zod/')) continue
        findings.push(
          this.finding(
            file.path,
            spec.line,
            'zod-outside-validator',
            'architecture.md §3',
            `importa "${specifier}" direto; o z configurado sai de shared/src/validator.ts (no backend, por #core/validator)`,
          ),
        )
      }
    }
    return findings
  }

  /**
   * `architecture.md` §2 and §9: `shared/` depends on `zod` only, plus
   * the Tiptap extension list in its own file (decision #59). Specs bring
   * their runner.
   */
  private sharedPackages(): Finding[] {
    const findings: Finding[] = []
    for (const file of this.files) {
      if (!file.path.startsWith(SHARED_SRC) || SHARED_TEST.test(file.path))
        continue
      for (const spec of this.imports(file)) {
        const { specifier } = spec
        if (!BARE_PACKAGE.test(specifier)) continue
        if (specifier === 'zod' || specifier.startsWith('zod/')) continue
        if (file.path === RICH_TEXT_HOME && RICH_TEXT_PACKAGE.test(specifier))
          continue
        findings.push(
          this.finding(
            file.path,
            spec.line,
            'shared-package',
            'architecture.md §2',
            `importa "${specifier}"; shared/ so depende de zod (e de @tiptap/* e lowlight so em ${RICH_TEXT_HOME}, regua #237)`,
          ),
        )
      }
    }
    return findings
  }

  /** `backend.md` §1.3: the arrow between layers points inward. */
  private layerImports(): Finding[] {
    const findings: Finding[] = []
    for (const file of this.codeFiles()) {
      for (const spec of this.imports(file)) {
        const target = this.resolve(file.path, spec.specifier)
        const problem = this.layerProblem(file.path, spec.specifier, target)
        if (problem === null) continue
        findings.push(
          this.finding(
            file.path,
            spec.line,
            problem.rule,
            'backend.md §1.3',
            problem.message,
          ),
        )
      }
    }
    return findings
  }

  // ------------------------------------------------------------- use-case

  /**
   * `backend.md` §4.2 and §3: a business failure is `left`, never `throw` nor
   * `*OrFail()`; the log tag and the 500 code are the action's; the session
   * scope is called `actor` (`backend.md` §4.3).
   */
  private useCaseBody(): Finding[] {
    const findings: Finding[] = []
    for (const file of this.files) {
      if (
        !file.path.startsWith(FEATURES) ||
        !file.path.endsWith('.use-case.ts')
      )
        continue
      const code = this.stripComments(file.content)
      const action = this.actionOf(file.path)
      const lines = code.split('\n')

      lines.forEach((line, index) => {
        const lineNumber = index + 1
        if (/(^|[^.\w])throw\s/.test(line)) {
          findings.push(
            this.finding(
              file.path,
              lineNumber,
              'throw-in-use-case',
              'backend.md §4.2',
              'falha de negocio e left(HTTPException), nao throw',
            ),
          )
        }
        if (/\b(?:\w+OrFail|orFail)\s*\(/.test(line)) {
          findings.push(
            this.finding(
              file.path,
              lineNumber,
              'or-fail-in-use-case',
              'backend.md §4.2',
              'orFail()/*OrFail() conta como throw; o vazio vira left(NotFound)',
            ),
          )
        }
      })

      if (action) findings.push(...this.derivedNames(file.path, code, action))

      for (const alias of this.payloadSessionAliases(code)) {
        findings.push(
          this.finding(
            file.path,
            alias.line,
            'session-scope',
            'backend.md §4.3',
            `"${alias.name}" no Payload; o escopo de sessao se chama actor`,
          ),
        )
      }
    }
    return findings
  }

  /**
   * `backend.md` §3: the log tag (`[<module>/<resource> > <action>]`, an
   * intermediate step in its own bracket) and the 500 code
   * (`<MODULE>_<RESOURCE>_<ACTION>_ERROR`, resource in the singular) derive from the
   * path, always with the module. The call may break across lines.
   */
  private derivedNames(
    path: string,
    code: string,
    action: ActionPath,
  ): Finding[] {
    const findings: Finding[] = []
    const tag = `${action.module}/${action.resource} > ${action.action}`
    for (const match of code.matchAll(
      /\b(?:console|logger)\.\w+\([^'"`]{0,200}?['"`]\[([^\]\n]*)\]/g,
    )) {
      if (match[1] === tag) continue
      findings.push(
        this.finding(
          path,
          this.lineOf(code, (match.index ?? 0) + match[0].length),
          'log-tag',
          'backend.md §3',
          `tag "[${match[1] ?? ''}]"; a da acao e "[${tag}]"`,
        ),
      )
    }

    const snake = (kebab: string): string =>
      kebab.replace(/-/g, '_').toUpperCase()
    const expected = [
      snake(action.module),
      snake(this.singular(action.resource)),
      snake(action.action),
      'ERROR',
    ].join('_')
    for (const match of code.matchAll(
      /\bInternalServerError\(([\s\S]{0,300}?)['"`]([A-Z][A-Z0-9_]*)['"`]/g,
    )) {
      if (match[2] === expected) continue
      findings.push(
        this.finding(
          path,
          this.lineOf(code, (match.index ?? 0) + match[0].length),
          'code-500',
          'backend.md §3',
          `codigo do 500 "${match[2] ?? ''}"; o da acao e "${expected}"`,
        ),
      )
    }
    return findings
  }

  /** `backend.md` §4.6 (Fastify): a policy is injected and called in the use-case, never in the controller. */
  private policyCalls(): Finding[] {
    const findings: Finding[] = []
    for (const file of this.files) {
      if (
        !file.path.startsWith(FEATURES) ||
        !file.path.endsWith('.controller.ts')
      )
        continue
      const code = this.stripComments(file.content)
      const match = /\b[A-Z]\w*Policy\b/.exec(code)
      if (!match) continue
      findings.push(
        this.finding(
          file.path,
          this.lineOf(code, match.index),
          'policy-outside-use-case',
          'backend.md §4.6',
          `${match[0]} no controller; a policy entra no use-case com (actor, target)`,
        ),
      )
    }
    return findings
  }

  /**
   * `backend.md` §4.3: whoever acts comes in as `actor`, validated by
   * `ActorSchema` in the middleware. Reading `request.user` (the raw JWT) or the
   * old `ActorScope` bypasses the schema: one finding per feature
   * or extension file, on the first occurrence. The `actorUserId` in `Payload` falls into
   * `payloadSessionAliases`; as a service input key (the id the
   * row service reads) it is not the session scope and passes.
   */
  private legacyActor(): Finding[] {
    const findings: Finding[] = []
    for (const file of this.files) {
      if (
        !file.path.startsWith(FEATURES) &&
        !file.path.startsWith('app/extensions/')
      )
        continue
      if (SPEC.test(file.path)) continue
      const code = this.stripComments(file.content)
      const match = LEGACY_ACTOR.exec(code)
      if (!match) continue
      findings.push(
        this.finding(
          file.path,
          this.lineOf(code, match.index),
          'session-scope',
          'backend.md §4.3',
          `"${match[0]}"; o escopo de sessao se chama actor (Actor de ActorSchema)`,
        ),
      )
    }
    return findings
  }

  /**
   * `_shared` is only a pure function (`backend.md` §4.9, `architecture.md` §3): it does not
   * import as a value a model, repository, service, ENV reader or config,
   * nor a database, disk, network or process driver; it does not call `fetch` nor read
   * `process.env`. The template method base (`.base.ts`) is left out.
   */
  private sharedPurity(): Finding[] {
    const findings: Finding[] = []
    for (const file of this.files) {
      if (!file.path.startsWith(FEATURES)) continue
      const name = posix.basename(file.path)
      if (!this.isShared(name) || name.endsWith('.base.ts')) continue
      const code = this.stripComments(file.content)
      const problems: Array<{ index: number; what: string }> = []
      for (const match of code.matchAll(
        /\bimport\s+(type\s+)?[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g,
      )) {
        const specifier = match[2] ?? ''
        if (match[1] !== undefined || !SHARED_IO.test(specifier)) continue
        problems.push({ index: match.index ?? 0, what: `importa ${specifier}` })
      }
      for (const match of code.matchAll(/\bfetch\s*\(|\bprocess\.env\b/g)) {
        problems.push({ index: match.index ?? 0, what: match[0] })
      }
      for (const problem of problems.sort((a, b) => a.index - b.index)) {
        findings.push(
          this.finding(
            file.path,
            this.lineOf(code, problem.index),
            'shared-with-io',
            'backend.md §4.9',
            `_shared e funcao pura: ${problem.what}; a dependencia vai para a casa dela`,
          ),
        )
      }
    }
    return findings
  }

  /**
   * `backend.md` §4.1: the use-case only receives the validator output plus the
   * `actor`; spreading the raw body (`...request.body`, `query`, `params`,
   * `headers`) into the payload is mass assignment.
   */
  private rawBodySpread(): Finding[] {
    const findings: Finding[] = []
    for (const file of this.codeFiles()) {
      if (!file.path.endsWith('.controller.ts')) continue
      const code = this.stripComments(file.content)
      for (const match of code.matchAll(
        /\.\.\.\s*\(?\s*(?:request|req|context\.request)\.(?:body|query|params|headers|all\(\))/g,
      )) {
        findings.push(
          this.finding(
            file.path,
            this.lineOf(code, match.index ?? 0),
            'raw-body-spread',
            'backend.md §4.1',
            `${match[0]} no payload; o use-case recebe so a saida do validator e o actor`,
          ),
        )
      }
    }
    return findings
  }

  /**
   * `typescript.md` §2.1: a type checked only at the boundary. `typeof x ===`,
   * `'k' in x`, `instanceof` and `Array.isArray` stay in the validator and in the
   * named readers (`RowValues`, `FieldInput`, `Json` of `shared`); inside an
   * entity, use-case and service they are a deviation. The class that receives
   * outside data goes into `typeBoundaries`, with its reason; a listed boundary
   * that left the tree is a finding, so the list keeps no dead exemption.
   */
  private runtimeTypeChecks(): Finding[] {
    const findings: Finding[] = []
    const boundaries = new Set(
      this.config.typeBoundaries.map((boundary) => boundary.file),
    )
    const present = new Set(this.files.map((file) => file.path))
    for (const boundary of boundaries) {
      if (present.has(boundary)) continue
      findings.push(
        this.finding(
          boundary,
          1,
          'stale-type-boundary',
          'typescript.md §2.1',
          'type boundary listed in typeBoundaries that no longer exists; remove it from the list',
        ),
      )
    }
    for (const file of this.codeFiles()) {
      if (!file.path.startsWith('app/')) continue
      if (SPEC.test(file.path) || file.path.endsWith('.validator.ts')) continue
      if (boundaries.has(file.path)) continue
      const code = this.stripComments(file.content)
      for (const match of code.matchAll(RUNTIME_TYPE_CHECK)) {
        findings.push(
          this.finding(
            file.path,
            this.lineOf(code, match.index ?? 0),
            'runtime-type-check',
            'typescript.md §2.1',
            `${match[0].trim()} fora da fronteira; o tipo vem do contrato ou de um leitor nomeado`,
          ),
        )
      }
    }
    return findings
  }

  /** `backend.md` §4.8: a trash filter only in the model and the repository, except for the exemption list. */
  private softDelete(): Finding[] {
    const exempt = new Set(this.config.softDeleteExempt)
    const findings: Finding[] = []
    const filter = new RegExp(SOFT_DELETE_FILTER.source, 'g')
    for (const file of this.codeFiles()) {
      if (!file.path.startsWith('app/')) continue
      if (SOFT_DELETE_HOMES.some((home) => file.path.startsWith(home))) continue
      // An extension's repositories and models are homes too (§3.1).
      if (EXTENSION_REPOSITORY.test(file.path)) continue
      if (EXTENSION_MODEL.test(file.path)) continue
      if (SPEC.test(file.path) || exempt.has(file.path)) continue
      const code = this.stripComments(file.content)
      // One per occurrence: the baseline counts each one (6.4 zeroes it).
      for (const match of code.matchAll(filter)) {
        findings.push(
          this.finding(
            file.path,
            this.lineOf(code, match.index ?? 0),
            'trash-filter',
            'backend.md §4.8',
            'filtro de lixeira (trashed/deletedAt) fora do model e do repository; registre em softDeleteExempt se for de proposito',
          ),
        )
      }
    }
    return findings
  }

  // ------------------------------------------------------------- ENV

  /**
   * `backend.md` §6 and `backend-fastify.md` §7: a key nobody reads goes away, and
   * `process.env` outside the reader is a deviation.
   */
  private environment(): Finding[] {
    const findings: Finding[] = []
    const reader = this.byPath.get(ENV_READER)
    if (!reader) {
      return [
        this.finding(
          ENV_READER,
          1,
          'env-reader',
          'backend.md §6',
          'leitor de ENV ausente',
        ),
      ]
    }

    const schemaStart = reader.content.search(
      /export const EnvSchema\s*=\s*z\s*\.object\(\{/,
    )
    const schema = reader.content.slice(Math.max(schemaStart, 0))
    const outside = new Set(this.config.envOutsideReader)
    const used = this.envReads()

    // The key of the schema is the name of the variable, so the rename the old reader
    // allowed (`env-name`) cannot happen: what is left to check is a key nobody reads.
    for (const match of schema.matchAll(/^ {4}([A-Z][A-Z0-9_]*):/gm)) {
      const [, key = ''] = match
      const line = this.lineOf(
        reader.content,
        Math.max(schemaStart, 0) + (match.index ?? 0),
      )
      if (used.has(key) || outside.has(key)) continue
      findings.push(
        this.finding(
          ENV_READER,
          line,
          'dead-env',
          'backend.md §6',
          `${key} e declarada e ninguem le Env.${key}`,
        ),
      )
    }

    for (const file of this.codeFiles()) {
      if (file.path === ENV_READER || SPEC.test(file.path)) continue
      const code = this.stripComments(file.content)
      const match = /\bprocess\.env\b/.exec(code)
      if (!match) continue
      findings.push(
        this.finding(
          file.path,
          this.lineOf(code, match.index),
          'process-env-outside-reader',
          'backend-fastify.md §7',
          'process.env lido fora de start/env.ts; exponha um getter no leitor',
        ),
      )
    }
    return findings
  }

  /** `tooling.md` §8.4: MinIO never goes to production. */
  private minioOnlyInTestInfra(): Finding[] {
    const findings: Finding[] = []
    for (const file of this.files) {
      if (MINIO_HOMES.some((home) => file.path.startsWith(home))) continue
      // Test code never ships, and `backend.md` §5.4 asks for every upload
      // rule to be tested against the MinIO.
      if (file.path.startsWith('tests/') || SPEC.test(file.path)) continue
      file.content.split('\n').forEach((line, index) => {
        if (!MINIO.test(line)) return
        findings.push(
          this.finding(
            file.path,
            index + 1,
            'minio-outside-test',
            'tooling.md §8.4',
            'MinIO so em backend/docker-compose.yml e backend/infra/minio/; producao e S3 ou R2',
          ),
        )
      })
    }
    return findings
  }

  /**
   * `backend-fastify.md` §4: the referenced side goes through its own scoped
   * collection, with its own projection; `$lookup` skips both.
   */
  private relationByIn(): Finding[] {
    const findings: Finding[] = []
    for (const file of this.codeFiles()) {
      if (file.path === LOOKUP_HOME || SPEC.test(file.path)) continue
      this.stripComments(file.content)
        .split('\n')
        .forEach((line, index) => {
          if (!LOOKUP.test(line)) return
          findings.push(
            this.finding(
              file.path,
              index + 1,
              'relation-by-in',
              'backend-fastify.md §4',
              'relacao por $in na collection escopada do outro lado (findPageOrderedByRef, loadRefs), nunca $lookup',
            ),
          )
        })
    }
    return findings
  }
}
