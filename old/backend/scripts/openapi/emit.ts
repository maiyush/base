import { type TagRule, OpenApiTags } from '#config/openapi'
import { OpenApiResponse } from '#core/openapi/response'
import type { SchemaObject } from '#core/openapi/types'

import {
  type IntrospectedError,
  type MiddlewareUse,
  type ResponseShape,
  type RouteIntrospection,
  Introspect,
} from './introspect'

/**
 * Builds the text of `schema.generated.ts`.
 *
 * The generated file emits **calls**, not expanded JSON: `OpenApiResponse.detail('user/users')`
 * instead of the 120 lines of the serialized user. They are evaluated on module
 * import, before `kernel.register(bootstrap, ...)`, so AJV and
 * `fast-json-stringify` get a concrete schema when registering the route
 * — same as today. The gain is the diff: a new route comes in as ~15 readable
 * lines, and not as a block nobody reviews.
 */

/**
 * The summary of each operation, built from the folder name plus the group's
 * noun: `create` under `/users` becomes "Criar usuario".
 *
 * The pairs in `config/openapi.ts` cover a good part of the operations. The
 * alternative was a hand-written summary per operation, which is where the
 * documentation starts to age. An action outside this table falls back to
 * `"<METHOD> <prefix>"` — or to the `summary` the controller declared.
 */
export const ACTION_SUMMARY: Readonly<
  Record<string, (rule: TagRule) => string>
> = {
  create: (rule) => `Criar ${rule.singular}`,
  show: (rule) => `Detalhar ${rule.singular}`,
  'show-by-slug': (rule) => `Detalhar ${rule.singular} por slug`,
  update: (rule) => `Atualizar ${rule.singular}`,
  delete: (rule) => `Remover ${rule.singular} permanentemente`,
  list: (rule) => `Listar ${rule.plural}`,
  'export-csv': (rule) => `Exportar ${rule.plural} em CSV`,
  'import-csv': (rule) => `Importar ${rule.plural} de CSV`,
  paginate: (rule) => `Listar ${rule.plural} com paginação`,
  archive: (rule) => `Enviar ${rule.singular} para a lixeira`,
  unarchive: (rule) => `Restaurar ${rule.singular} da lixeira`,
  purge: (rule) => `Esvaziar a lixeira de ${rule.plural}`,
  'bulk-archive': (rule) => `Enviar ${rule.plural} para a lixeira em lote`,
  'bulk-unarchive': (rule) => `Restaurar ${rule.plural} da lixeira em lote`,
  // `restore` stays for the extension route that still uses it (bpm-modeler).
  restore: (rule) => `Restaurar ${rule.singular} da lixeira`,
  'bulk-delete': (rule) => `Excluir ${rule.plural} permanentemente em lote`,
  'bulk-update': (rule) => `Atualizar ${rule.plural} em lote`,
  reorder: (rule) => `Reordenar ${rule.plural}`,
  'auto-save': (rule) => `Salvar rascunho de ${rule.singular}`,
}

/**
 * Description of each failure status. The specific text — which capability,
 * which use-case message — is appended to these.
 */
const ERROR_DESCRIPTION: Readonly<Record<number, string>> = {
  400: 'Requisição inválida',
  401: 'Não autorizado - Autenticação necessária',
  403: 'Proibido - Permissão insuficiente',
  404: 'Recurso não encontrado',
  409: 'Conflito com o estado atual',
  410: 'Recurso não está mais disponível',
  412: 'Pré-condição não satisfeita',
  413: 'Payload excede o limite',
  422: 'Payload recusado pela validação',
  500: 'Erro interno do servidor',
  502: 'Falha ao falar com um serviço externo',
  503: 'Serviço indisponível',
}

/**
 * `VALIDATION_ERROR` is the `code` of the 422 the global handler returns when
 * Zod rejects the payload (`exceptions/handler.ts`, the
 * `E_VALIDATION_ERROR` branch). Every operation with a validator can return it, and no
 * use-case declares it.
 */
const VALIDATION_ERROR: IntrospectedError = {
  status: 422,
  code: 'VALIDATION_ERROR',
  message: '',
}

/** The global handler's fallback 500. */
const SERVER_ERROR: IntrospectedError = {
  status: 500,
  code: 'SERVER_ERROR',
  message: '',
}

export class Emit {
  // ---------------------------------------------------------------------------
  // Protection
  // ---------------------------------------------------------------------------

  /**
   * The detail only the middleware argument tells, appended to the 403
   * description. The generator already knows *that* there is a barrier by reading the chain; this says
   * **which**, which is what the API consumer needs to ask for access.
   */
  static protectionDetail(use: MiddlewareUse): string | null {
    const [argument] = use.args

    if (use.name === 'PermissionMiddleware') {
      if (typeof argument !== 'string') return null
      return `Exige a capacidade \`${argument}\`.`
    }

    if (use.name === 'RoleMiddleware') {
      if (!Array.isArray(argument)) return null
      return `Exige um destes papéis: ${argument.join(', ')}.`
    }

    if (use.name === 'TableAccessMiddleware') {
      if (typeof argument !== 'object' || argument === null) return null
      const permission: unknown = Reflect.get(argument, 'requiredPermission')
      if (typeof permission !== 'string') return null
      return `Exige a permissão \`${permission}\` na tabela.`
    }

    return null
  }

  /**
   * `AuthenticationMiddleware({ optional: true })` does not return 401: without a token the
   * chain goes on and the handler decides. Its 403 (`NOT_A_WORKSPACE_MEMBER`)
   * still applies, because it is only evaluated when there is a user.
   */
  static dropsUnauthorized(use: MiddlewareUse): boolean {
    if (use.name !== 'AuthenticationMiddleware') return false

    const [argument] = use.args
    if (typeof argument !== 'object' || argument === null) return false

    return Reflect.get(argument, 'optional') === true
  }

  /**
   * The operation's `security` block, or `null` when it does not look at the session.
   *
   * **Optional** auth is not "no security": the route behaves differently with and
   * without the cookie — the row listing of a public table returns more for whoever
   * is logged in. In OpenAPI that is written with both alternatives, and the empty `{}`
   * is the one that says "also answers anonymously". Omitting the block would make Scalar's
   * "Test Request" never send the cookie on those routes.
   */
  static securityOf(middlewares: ReadonlyArray<MiddlewareUse>): string | null {
    const auth = middlewares.filter(function (use) {
      return use.name === 'AuthenticationMiddleware'
    })

    if (auth.length === 0) return null
    if (auth.every((use) => Emit.dropsUnauthorized(use))) {
      return '[{ cookieAuth: [] }, {}]'
    }

    return '[{ cookieAuth: [] }]'
  }

  // ---------------------------------------------------------------------------
  // Serialization
  // ---------------------------------------------------------------------------

  /** Value -> TypeScript source. Prettier normalizes quotes and braces afterwards. */
  static literal(value: unknown): string {
    return JSON.stringify(value)
  }

  /**
   * The block of a failure.
   *
   * The `code` comes out restricted by `enum` to the values **that operation**
   * really returns — that is what makes the failure list exhaustive instead of
   * decorative, and it is what the client decides on.
   *
   * The **message does not become an `enum`**, even though the use-case literals are
   * at hand. Part of them is built from a template (`Menu ${id} nao encontrado`) and cannot
   * be enumerated; an incomplete enum does not break serialization —
   * `fast-json-stringify` does not enforce it —, but it makes whoever generates a typed client
   * get a union of literals the real value does not satisfy. The messages
   * go into the description, which is prose and not contract.
   */
  static errorBlock(
    status: number,
    errors: ReadonlyArray<IntrospectedError>,
    detail: string | null,
  ): string {
    const codes = [...new Set(errors.map((error) => error.code))].sort()
    const base = ERROR_DESCRIPTION[status] ?? 'Falha'

    const parts = [base]
    if (detail) parts.push(detail)

    // A message that only repeats the status description adds nothing.
    const messages = [
      ...new Set(
        errors
          .map((error) => error.message)
          .filter(Boolean)
          .filter((message) => !base.includes(message)),
      ),
    ]

    if (messages.length > 0) parts.push(messages.join(' · '))

    const description = parts
      .map((part) => part.replace(/\.$/, ''))
      .join('. ')
      .concat('.')

    return `OpenApiResponse.buildErrorResponse(${status}, ${Emit.literal(codes)}, ${Emit.literal({ description })})`
  }

  static collectErrors(
    route: RouteIntrospection,
    context: EmitContext,
  ): Map<number, IntrospectedError[]> {
    const collected: IntrospectedError[] = []

    for (const use of route.middlewares) {
      const errors = context.middlewareErrors.get(use.name)
      if (!errors) continue

      for (const error of errors) {
        if (error.status === 401 && Emit.dropsUnauthorized(use)) continue
        collected.push(error)
      }
    }

    if (route.body || route.query || route.params)
      collected.push(VALIDATION_ERROR)

    collected.push(...route.errors)

    for (const [rawStatus, declared] of Object.entries(
      route.docs?.errors ?? {},
    )) {
      const status = Number(rawStatus)
      for (const code of [declared].flat()) {
        collected.push({ status, code, message: '' })
      }
    }

    // The fallback 500 applies to every route; the use-case ones add to it.
    collected.push(SERVER_ERROR)

    const byStatus = new Map<number, IntrospectedError[]>()
    for (const error of Introspect.dedupErrors(collected)) {
      const bucket = byStatus.get(error.status) ?? []
      bucket.push(error)
      byStatus.set(error.status, bucket)
    }

    return byStatus
  }

  /**
   * The body of the success response.
   *
   * The order of the questions matters. What the **controller** does beats what the
   * use-case declares: `sign-in` returns `Either<HTTPException, Entity>` and calls
   * `send()` without an argument, and what goes on the wire is the empty body.
   *
   * Then comes the envelope, read from the return type. And only at the end the item body:
   * the registry answers for it when the slice is registered — it is what
   * carries the `omit` and the preloaded relations — and, when it is not, the
   * type the use-case declared applies, resolved through the AST.
   */
  static successBlock(route: RouteIntrospection): string {
    const key = Emit.literal(route.directory)
    const shape = route.response

    if (route.redirects) return `OpenApiResponse.nothing('Redirecionamento')`
    if (route.successStatus === 204)
      return `OpenApiResponse.nothing('Sucesso, sem corpo')`
    if (route.emptyBody) return `OpenApiResponse.nothing('Sucesso, sem corpo')`
    if (route.nullBody) return `OpenApiResponse.nullBody('Sucesso, corpo null')`
    if (route.sendsFile) return `OpenApiResponse.file('Arquivo para download')`
    if (route.sentShape) return Emit.literal(route.sentShape)
    if (!shape) return Emit.fallback(route, key)

    // One `kind` per entry, instead of one `if` per member of the same closed union:
    // a new member in `ResponseShape` does not compile without saying what it emits.
    // The re-narrow inside the closure reopens the discriminated union; the
    // impossible branch falls into `fallback`, which is what the `if` chain already did.
    const BY_KIND = {
      empty: (): string => `OpenApiResponse.nothing('Sucesso, sem corpo')`,
      null: (): string => `OpenApiResponse.nullBody('Sucesso, corpo null')`,
      file: (): string => `OpenApiResponse.file('Arquivo para download')`,
      redirect: (): string => `OpenApiResponse.nothing('Redirecionamento')`,

      literal: (): string => {
        if (shape.kind !== 'literal') return Emit.fallback(route, key)
        return Emit.literal(shape.schema)
      },

      paginated: (): string => {
        if (shape.kind !== 'paginated') return Emit.fallback(route, key)
        if (shape.schema) return Emit.literal(shape.schema)
        return `OpenApiResponse.paginated(${key})`
      },

      collection: (): string => {
        if (shape.kind !== 'collection') return Emit.fallback(route, key)
        if (shape.schema) return Emit.literal(shape.schema)
        return `OpenApiResponse.collection(${key})`
      },

      wrapped: (): string => {
        if (shape.kind !== 'wrapped') return Emit.fallback(route, key)
        if (shape.schema) return Emit.literal(shape.schema)
        return `OpenApiResponse.wrapped(${key})`
      },

      named: (): string => {
        if (shape.kind !== 'named') return Emit.fallback(route, key)
        if (shape.extra && OpenApiResponse.hasResponse(route.directory)) {
          return `OpenApiResponse.merge(OpenApiResponse.detail(${key}), ${Emit.literal(shape.extra)})`
        }
        return Emit.fallback(route, key)
      },
    } as const satisfies Record<ResponseShape['kind'], () => string>

    return BY_KIND[shape.kind]()
  }

  /**
   * No readable shape in the use-case. If the slice is registered, its resource is
   * the response; otherwise the operation goes out with an open contract — and the warning flags it.
   */
  static fallback(route: RouteIntrospection, key: string): string {
    if (OpenApiResponse.hasResponse(route.directory))
      return `OpenApiResponse.detail(${key})`

    return `OpenApiResponse.open('Sucesso')`
  }

  static deriveSummary(
    route: RouteIntrospection,
    rule: TagRule | undefined,
  ): string {
    if (route.docs?.summary) return route.docs.summary

    const build = ACTION_SUMMARY[route.action]
    if (build && rule?.singular) return build(rule)

    return `${route.method.toUpperCase()} ${route.path}`
  }

  // ---------------------------------------------------------------------------
  // Operation
  // ---------------------------------------------------------------------------

  /** Is there a binary field in the payload? Then it is multipart, not JSON. */
  static isMultipart(schema: SchemaObject): boolean {
    const properties = schema.properties
    if (typeof properties !== 'object' || properties === null) return false

    return Object.values(properties).some(function (property) {
      if (typeof property !== 'object' || property === null) return false
      return Reflect.get(property, 'format') === 'binary'
    })
  }

  static emitOperation(
    route: RouteIntrospection,
    context: EmitContext,
    schemaOf: (reference: { name: string; specifier: string }) => string,
  ): string {
    const rule = OpenApiTags.resolveTag(route.path)

    if (!rule) {
      context.warnings.push(
        `${route.method.toUpperCase()} ${route.path}: nenhum prefixo de ` +
          '`config/openapi.ts` casa com este caminho. A operação cai em ' +
          '"Sem grupo" na barra lateral.',
      )
    }

    const lines: string[] = []

    lines.push(`tags: [${Emit.literal(rule?.name ?? 'Sem grupo')}],`)
    lines.push(`summary: ${Emit.literal(Emit.deriveSummary(route, rule))},`)

    if (route.docs?.description) {
      lines.push(`description: ${Emit.literal(route.docs.description)},`)
    }

    const security = Emit.securityOf(route.middlewares)
    if (security) lines.push(`security: ${security},`)

    if (route.params) lines.push(`params: ${schemaOf(route.params)},`)
    if (route.query) {
      lines.push(`querystring: ${schemaOf(route.query)},`)
    }
    const body = route.body ?? route.declaredBody
    if (body) lines.push(`body: ${schemaOf(body)},`)
    if (!body && route.declaredBodySchema) {
      lines.push(`body: ${Emit.literal(route.declaredBodySchema)},`)

      // Derived from the schema itself, not declared: a `format: 'binary'` field
      // only exists in uploads, and uploads do not travel as JSON. Without this Scalar's "Test
      // Request" — and the client generated from the document — send
      // the wrong body.
      if (Emit.isMultipart(route.declaredBodySchema)) {
        lines.push(`consumes: ['multipart/form-data'],`)
      }
    }

    const responses: string[] = []

    // `magic-link` calls `.redirect()` without going through `.status()`; Fastify
    // answers 302. Documenting 200 there would promise a body that never comes.
    let status = route.successStatus ?? 200
    if (route.redirects && !route.successStatus) status = 302
    responses.push(`${status}: ${Emit.successBlock(route)},`)

    const detail = route.middlewares
      .map((use) => Emit.protectionDetail(use))
      .filter(Boolean)
      .join(' ')

    for (const [failure, errors] of [
      ...Emit.collectErrors(route, context),
    ].sort(([left], [right]) => left - right)) {
      let hint: string | null = null
      if (failure === 403 && detail) hint = detail

      responses.push(`${failure}: ${Emit.errorBlock(failure, errors, hint)},`)
    }

    lines.push(`response: {\n${responses.join('\n')}\n},`)

    return `{\n${lines.join('\n')}\n}`
  }

  static routeKey(route: RouteIntrospection): string {
    return `${route.method.toUpperCase()} ${route.path}`
  }
}

export type EmitContext = {
  /** Errors each middleware can return, read from its source. */
  readonly middlewareErrors: ReadonlyMap<string, IntrospectedError[]>
  readonly warnings: string[]
}
