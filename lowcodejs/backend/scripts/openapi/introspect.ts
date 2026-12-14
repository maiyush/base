import { dirname, relative, resolve as resolvePath } from 'node:path'

import { getInstanceByToken } from 'fastify-decorators'
import ts from 'typescript'

import { BASE_LOCALE } from '#core/i18n'
import type { OperationDocs, SchemaObject } from '#core/openapi/types'
import I18nService from '#services/i18n/i18n.service'

import { IntrospectResponse, type ResponseShape } from './introspect-response'
import {
  type MiddlewareUse,
  type ValidatorPart,
  type IntrospectedError,
  FACTORY_STATUS,
} from './introspect-syntax'

export { FACTORY_STATUS, ARRAY_TYPE_NAMES } from './introspect-syntax'
export type {
  MiddlewareUse,
  ValidatorPart,
  IntrospectedError,
} from './introspect-syntax'
export type { ResponseShape } from './introspect-response'

/**
 * Reads the contract the code already declares.
 *
 * That is the difference from writing a `*.schema.ts` per route: there the
 * documentation is only complete if someone remembers to annotate it, and the annotation
 * ages apart from the code. Here the controller already says everything, in the code that runs in production:
 *
 * ```ts
 * @POST({ url: '/users', options: { onRequest: [AuthenticationMiddleware({ optional: false })] } })
 * async handle(request, response) {
 *   const body = await UserCreateBodyValidator.validate(request.body);
 *   ...
 *   return response.status(201).send(result.value);
 * }
 * ```
 *
 * Path, method, session requirement, capability, payload and success status
 * are all there. The sibling use-case provides the response shape
 * (`type Response = Either<HTTPException, X>`) and the domain errors.
 */

export type ValidatorReference = {
  name: string
  /** Specifier already resolved to a project alias (`#core/...`, `#services/...`). */
  specifier: string
  /**
   * The key of the validator that describes this source, when the action validates the
   * sources together (`validate({ params: request.params, body: request.body })`).
   * Absent, the whole validator is the source.
   */
  part?: ValidatorPart
  /**
   * Declared in `docs` for the document only (an upload body): the route does not
   * validate it, so it is published as JSON Schema and never reaches the compiler.
   */
  documentationOnly?: boolean
}

export class Introspect extends IntrospectResponse {
  static readDocs(source: ts.SourceFile): Record<string, DeclaredDocs> {
    const found: Record<string, DeclaredDocs> = {}

    for (const statement of source.statements) {
      if (!ts.isVariableStatement(statement)) continue

      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue
        if (declaration.name.text !== 'docs') continue

        let initializer = declaration.initializer
        if (!initializer) continue

        // `defineDocs({...})` — unwraps the typed identity.
        if (ts.isCallExpression(initializer)) {
          initializer = initializer.arguments[0]
        }
        if (!initializer || !ts.isObjectLiteralExpression(initializer)) continue

        for (const property of initializer.properties) {
          if (!ts.isPropertyAssignment(property)) continue
          if (!ts.isObjectLiteralExpression(property.initializer)) continue

          const handler = property.name.getText().replace(/['"]/g, '')
          const entry: DeclaredDocs = { docs: {} }

          for (const field of property.initializer.properties) {
            if (!ts.isPropertyAssignment(field)) continue

            const key = field.name.getText().replace(/['"]/g, '')

            if (key === 'body') {
              if (ts.isIdentifier(field.initializer)) {
                entry.body = { identifier: field.initializer.text }
                continue
              }

              const raw = Introspect.literalOf(field.initializer)
              if (
                typeof raw === 'object' &&
                raw !== null &&
                !Array.isArray(raw)
              ) {
                entry.body = { schema: raw }
              }
              continue
            }

            const value = Introspect.literalOf(field.initializer)
            if (value === undefined) continue
            Reflect.set(entry.docs, key, value)
          }

          found[handler] = entry
        }
      }
    }

    return found
  }

  // ---------------------------------------------------------------------------
  // Use-case irmao
  // ---------------------------------------------------------------------------

  /**
   * Collects `HTTPException.Factory('message', 'CAUSE')`.
   *
   * Only literal arguments are read. A `code` built in a variable is not
   * guessed: it would be left out and `--strict` flags it, which is better than
   * documenting a guess. A message in a template literal loses the message but
   * keeps the `code`, which is what the client uses to decide.
   */
  static readErrors(
    source: ts.Node,
    method?: string,
    props?: ReadonlyMap<string, string>,
    followed: Set<string> = new Set(),
  ): IntrospectedError[] {
    const errors: IntrospectedError[] = []
    const seen = new Set<string>()

    const visit = function (node: ts.Node): void {
      if (!ts.isCallExpression(node)) return

      const callee = node.expression
      // `tableAccessException(denial)`: the service returns the reason, and the literal
      // lives in an imported translation function (a `_shared.<tema>.ts` or
      // `app/exceptions/`). Without descending into it, the route lost the errors the
      // use-case keeps returning.
      if (ts.isIdentifier(callee)) {
        for (const scope of Introspect.translatorOf(callee, followed)) {
          for (const error of Introspect.readErrors(
            scope,
            undefined,
            undefined,
            followed,
          )) {
            const key = `${error.status}:${error.code}`
            if (seen.has(key)) continue
            seen.add(key)
            errors.push(error)
          }
        }
        return
      }
      if (!ts.isPropertyAccessExpression(callee)) return
      // `ErrorTranslation.knownException(t, error)`: the translation is a static
      // member of a class in a translation file, and the same descent applies.
      if (
        ts.isIdentifier(callee.expression) &&
        callee.expression.text !== 'HTTPException'
      ) {
        for (const scope of Introspect.translatorOf(
          callee.expression,
          followed,
          callee.name.text,
        )) {
          for (const error of Introspect.readErrors(
            scope,
            undefined,
            undefined,
            followed,
          )) {
            const key = `${error.status}:${error.code}`
            if (seen.has(key)) continue
            seen.add(key)
            errors.push(error)
          }
        }
        return
      }
      if (callee.expression.getText() !== 'HTTPException') return

      const status = FACTORY_STATUS[callee.name.text]
      if (status === undefined) return

      const [messageNode, codeNode] = node.arguments

      // The `code` is required in the factory. An argument that is not a literal is not
      // guessed: the real code is in a variable.
      if (!codeNode) return
      const declared = Introspect.literalOf(codeNode)
      // `this.errorCode` in a base class: the literal lives in the subclass, and it is
      // the one `props` brings. Without this the own 500 of the two group field
      // trash routes left the contract.
      let fromSubclass: string | undefined
      if (ts.isPropertyAccessExpression(codeNode)) {
        if (codeNode.expression.kind === ts.SyntaxKind.ThisKeyword) {
          fromSubclass = props?.get(codeNode.name.text)
        }
      }
      let code = fromSubclass
      if (!code && typeof declared === 'string') code = declared
      if (!code) return

      const key = `${status}:${code}`
      if (seen.has(key)) return
      seen.add(key)

      // The `resources/lang/` key becomes the pt-BR sentence, the same the
      // contract described when the literal was in the call; a message with a
      // variable (`{ key, params }`) stays without a description, like the template
      // literal before it.
      // The use-case builds the sentence with `t(key)` (`backend-fastify.md` §12):
      // the key is the argument of `t`.
      let keyNode = messageNode
      if (
        keyNode &&
        ts.isCallExpression(keyNode) &&
        ts.isIdentifier(keyNode.expression) &&
        keyNode.expression.text === 't'
      ) {
        keyNode = keyNode.arguments[0]
      }
      let message = ''
      if (keyNode) {
        const literal = Introspect.literalOf(keyNode)
        if (typeof literal === 'string' && i18n.isMessageKey(literal)) {
          message = i18n.t(BASE_LOCALE, literal)
        }
      }

      errors.push({ status, code, message })
    }
    for (const scope of Introspect.scopeOf(source, method))
      Introspect.walk(scope, visit)

    return errors
  }

  /**
   * The translation function called by `callee`, when it is imported from a
   * `_shared.<tema>.ts` or from `app/exceptions/`. Reads the file synchronously
   * because `readErrors` is synchronous; the cache avoids rereading on each call.
   * `followed` cuts the cycle of a translation that calls another.
   */
  static translatorOf(
    callee: ts.Identifier,
    followed: Set<string>,
    member?: string,
  ): ts.Node[] {
    const file = callee.getSourceFile()
    const specifier = Introspect.collectImports(file).get(callee.text)

    // A translation that delegates to another one in the same file
    // (`tableIdDenialException` -> `accessDenialException`): with no import, the target
    // is the current file, as long as it is itself a translation one.
    let target: string | null = file.fileName
    if (specifier) target = Introspect.moduleFileOf(specifier, file.fileName)
    if (!target || !TRANSLATOR_FILE.test(target)) return []

    const key = `${target}#${callee.text}#${member ?? ''}`
    if (followed.has(key)) return []
    followed.add(key)

    if (!translatorSources.has(target)) {
      translatorSources.set(target, Introspect.parseFileSync(target))
    }
    const translator = translatorSources.get(target)
    if (!translator) return []

    if (member) {
      // The static member of the translation class: the arrow of a
      // `static readonly` or the body of a static method.
      const scopes: ts.Node[] = []
      for (const statement of translator.statements) {
        if (!ts.isClassDeclaration(statement)) continue
        if (statement.name?.text !== callee.text) continue
        for (const element of statement.members) {
          if (!element.name || !ts.isIdentifier(element.name)) continue
          if (element.name.text !== member) continue
          if (ts.isPropertyDeclaration(element) && element.initializer) {
            scopes.push(element.initializer)
          }
          if (ts.isMethodDeclaration(element)) scopes.push(element)
        }
      }
      return scopes
    }

    return translator.statements.filter(
      (statement): statement is ts.FunctionDeclaration =>
        ts.isFunctionDeclaration(statement) &&
        statement.name?.text === callee.text,
    )
  }

  /**
   * The snippets in which to look for the errors.
   *
   * A use-case in `app/features` only has `execute`, so the whole file
   * is the right scope. `PasswordsChannelUseCase`, however, has `list`, `create`,
   * `update` and `remove` in the same class: without restricting to the method the handler
   * calls, the listing would document the removal errors.
   */
  static scopeOf(
    source: ts.Node,
    method?: string,
    options: { readonly strict?: boolean } = {},
  ): ts.Node[] {
    if (!method) return [source]

    // A single-operation class: the whole file is the scope, because `execute`
    // delegates to private methods and that is where part of the errors live
    // (`SYSTEM_GROUP_PROTECTED` comes from a private guard of the use-case). The
    // restriction exists for the class with **several** public operations — the
    // extension use-cases —, where reading the whole file would make the listing
    // document the removal errors.
    //
    // `strict` is the service case: it has several public methods and only the
    // called ones answer for the route, even when the class declares only one.
    if (!options.strict && Introspect.publicMethods(source) < 2) return [source]

    const methods = Introspect.methodsOf(source)
    const entry = methods.get(method)
    if (!entry) return [source]

    // The public method delegates to private ones (`execute` -> `importDataOnly`), and that is
    // where part of the errors live. Follows `this.x()` to the methods of the
    // class itself, transitively — without that, gaining a second public
    // method (`inspect`) removed from the contract the errors that kept coming out.
    const scopes: ts.Node[] = []
    const pending = [entry]
    const visited = new Set<ts.Node>()
    while (pending.length > 0) {
      const current = pending.pop()
      if (!current || visited.has(current)) continue
      visited.add(current)
      scopes.push(current)
      for (const name of Introspect.ownCallsOf(current)) {
        const callee = methods.get(name)
        if (callee && !visited.has(callee)) pending.push(callee)
      }
    }

    return scopes
  }

  /** Every route declared in a controller file. */
  static async introspectController(
    file: string,
    root: string,
    featureRoot: string,
  ): Promise<RouteIntrospection[]> {
    const source = await Introspect.parseFile(file)
    if (!source) return []

    const imports = Introspect.collectImports(source)
    const constants = Introspect.collectConstants(source)
    for (const [name, value] of await Introspect.collectSharedGuards(
      source,
      imports,
      file,
      constants,
    )) {
      constants.set(name, value)
    }
    const docs = Introspect.readDocs(source)
    const directory = relative(featureRoot, dirname(file))
    const action = (file.split('/').pop() ?? '').replace(
      /\.controller\.ts$/,
      '',
    )

    const pending: Array<() => Promise<void>> = []
    const routes: RouteIntrospection[] = []

    Introspect.walk(source, function (node) {
      if (!ts.isClassDeclaration(node)) return

      const members = Introspect.constructorMembers(node)

      let prefix = ''
      for (const decorator of Introspect.decoratorsOf(node)) {
        const call = Introspect.decoratorCall(decorator)
        if (call?.name !== 'Controller') continue
        if (!call.argument || !ts.isObjectLiteralExpression(call.argument)) {
          continue
        }
        const route = Introspect.propertyOf(call.argument, 'route')
        if (!route) continue
        const value = Introspect.literalOf(route)
        if (typeof value === 'string') prefix = value
      }

      for (const member of node.members) {
        if (!ts.isMethodDeclaration(member)) continue

        for (const decorator of Introspect.decoratorsOf(member)) {
          const call = Introspect.decoratorCall(decorator)
          if (!call || !HTTP_DECORATORS.has(call.name)) continue
          if (!call.argument || !ts.isObjectLiteralExpression(call.argument)) {
            continue
          }

          const warnings: string[] = []
          const urlNode = Introspect.propertyOf(call.argument, 'url')
          let url = ''
          if (urlNode) {
            const value = Introspect.literalOf(urlNode)
            if (typeof value === 'string') url = value
            if (typeof value !== 'string') {
              warnings.push(`${file}: \`url\` do @${call.name} nao e literal.`)
            }
          }

          const optionsNode = Introspect.propertyOf(call.argument, 'options')
          let middlewares: MiddlewareUse[] = []
          let schemaRef: string | undefined
          if (optionsNode && ts.isObjectLiteralExpression(optionsNode)) {
            middlewares = Introspect.readMiddlewares(optionsNode, constants)

            const declared = Introspect.propertyOf(optionsNode, 'schema')
            if (declared && ts.isIdentifier(declared)) schemaRef = declared.text
          }

          const handler = member.name.getText()
          const findings = Introspect.readBody(member, members)

          // The controller also throws: `chat/upload` refuses the file type
          // with `HTTPException.BadRequest(...)` before calling any use-case.
          findings.errors.push(...Introspect.readErrors(member))

          const route: RouteIntrospection = {
            file,
            directory,
            method: call.name.toLowerCase(),
            path: Introspect.joinPath(prefix, url),
            handler,
            action,
            middlewares,
            successStatus: findings.successStatus,
            emptyBody: findings.emptyBody,
            nullBody: findings.nullBody,
            sendsFile: findings.sendsFile,
            redirects: findings.redirects,
            sentShape: findings.sentShape,
            schemaRef,
            docs: docs[handler]?.docs,
            errors: findings.errors,
            warnings,
          }

          for (const { slot, name, part } of findings.validators) {
            const specifier = imports.get(name)
            if (!specifier) continue
            route[slot] = {
              name,
              specifier: Introspect.toAlias(specifier, file, root),
            }
            if (part) route[slot] = { ...route[slot], part }
          }

          const declared = docs[handler]?.body
          if (declared?.schema) route.declaredBodySchema = declared.schema
          if (declared?.identifier) {
            const origin = imports.get(declared.identifier)
            if (origin) {
              route.declaredBody = {
                name: declared.identifier,
                specifier: Introspect.toAlias(origin, file, root),
                documentationOnly: true,
              }
            }
          }

          routes.push(route)

          pending.push(async function () {
            const found = await Introspect.readUseCases(
              findings.dependencies,
              imports,
              file,
              action,
            )

            if (!route.response) route.response = found.response ?? undefined

            // The controller error comes first: when both declare the same
            // status, whoever really answers is the controller's `send`.
            route.errors = Introspect.dedupErrors([
              ...route.errors,
              ...found.errors,
            ])
          })
        }
      }
    })

    for (const resolveRoute of pending) await resolveRoute()

    return routes
  }

  /**
   * The use-cases a handler reaches, and the services **they** reach.
   *
   * Preferring the injected dependency over the sibling file is not fussiness: in
   * `app/features` the sibling exists and both answers match, but the
   * extensions have one controller for several operations — `senhas.controller.ts`
   * has several routes over two use-cases. Reading the `this.<prop>.execute()` of each
   * handler says which of the two answers for that route; the file name does not.
   *
   * The second level exists because many domain errors do not live in the use-case: the
   * CSV row limit belongs to `CsvExportService`, the wrong Setup step to
   * the wizard guard, the repository being down to its HTTP client. They are
   * failures that would leave the contract for living one file further. The descent
   * stops at the second level and only through the methods actually called, so it does not
   * drag in the error of a neighboring operation.
   */
  static async readUseCases(
    dependencies: ReadonlyArray<{ type: string; method: string }>,
    imports: ReadonlyMap<string, string>,
    file: string,
    fallbackAction: string,
  ): Promise<{ response: ResponseShape | null; errors: IntrospectedError[] }> {
    const targets: Array<{ file: string; method?: string }> = []

    for (const { type, method } of dependencies) {
      const specifier = imports.get(type)
      if (!specifier) continue
      if (!specifier.startsWith('.')) continue

      const candidate = `${resolvePath(dirname(file), specifier)}.ts`
      if (!candidate.endsWith('.use-case.ts')) continue
      if (targets.some((target) => target.file === candidate)) continue

      targets.push({ file: candidate, method })
    }

    // Without a readable dependency, falls back to the sibling by name — which is the case of the
    // `app/features` controllers, where both match.
    if (targets.length === 0) {
      targets.push({
        file: file.replace(
          /[^/]+\.controller\.ts$/,
          `${fallbackAction}.use-case.ts`,
        ),
      })
    }

    const errors: IntrospectedError[] = []
    let response: ResponseShape | null = null

    for (const target of targets) {
      const source = await Introspect.parseFile(target.file)
      if (!source) continue

      if (!response)
        response = await Introspect.readResponseShape(source, target.method)
      // The template method subclass declares neither `Response` nor `execute`: the
      // shape is in the base, which is the one that answers.
      if (!response) {
        response = await Introspect.readBaseResponse(
          source,
          target.file,
          target.method,
        )
      }
      errors.push(...Introspect.readErrors(source, target.method))
      errors.push(...(await Introspect.readBaseClass(source, target.file)))
      errors.push(...(await Introspect.readDependencies(source, target)))
    }

    return { response, errors }
  }

  /**
   * The errors that live in the use-case's **base class**.
   *
   * `GroupFieldTrashUseCase` keeps the whole procedure of sending to and removing from
   * the trash, and both subclasses declare only the patch, the guard and the code. Without
   * descending into it both routes went out without `GROUP_NOT_FOUND`, without
   * `FIELD_NOT_FOUND` and without their own 500.
   */
  static async readBaseClass(
    source: ts.SourceFile,
    file: string,
    inherited: ReadonlyMap<string, string> = new Map(),
    depth = 0,
  ): Promise<IntrospectedError[]> {
    const imports = Introspect.collectImports(source)
    const errors: IntrospectedError[] = []
    if (depth > 4) return errors

    for (const statement of source.statements) {
      if (!ts.isClassDeclaration(statement)) continue

      // The subclass's `errorCode = 'X'` applies in the base, and the most derived wins.
      const props = new Map([
        ...Introspect.propertyLiterals(statement),
        ...inherited,
      ])

      for (const clause of statement.heritageClauses ?? []) {
        if (clause.token !== ts.SyntaxKind.ExtendsKeyword) continue

        for (const type of clause.types) {
          if (!ts.isIdentifier(type.expression)) continue

          const target = Introspect.moduleFileOf(
            imports.get(type.expression.text) ?? '',
            file,
          )
          if (!target) continue

          const base = await Introspect.parseFile(target)
          if (!base) continue

          errors.push(...Introspect.readErrors(base, undefined, props))
          // The services the base calls answer for the route like the
          // subclass's: the setup `advance` calls `SettingService`.
          errors.push(
            ...(await Introspect.readDependencies(base, { file: target })),
          )
          // Base of the base: the whole template method chain.
          errors.push(
            ...(await Introspect.readBaseClass(base, target, props, depth + 1)),
          )
        }
      }
    }

    return errors
  }

  /** The response shape declared in the base class (and in its base). */
  static async readBaseResponse(
    source: ts.SourceFile,
    file: string,
    method: string | undefined,
    depth = 0,
  ): Promise<ResponseShape | null> {
    if (depth > 4) return null
    const imports = Introspect.collectImports(source)

    for (const statement of source.statements) {
      if (!ts.isClassDeclaration(statement)) continue

      for (const clause of statement.heritageClauses ?? []) {
        if (clause.token !== ts.SyntaxKind.ExtendsKeyword) continue

        for (const type of clause.types) {
          if (!ts.isIdentifier(type.expression)) continue

          const target = Introspect.moduleFileOf(
            imports.get(type.expression.text) ?? '',
            file,
          )
          if (!target) continue

          const base = await Introspect.parseFile(target)
          if (!base) continue

          const shape =
            (await Introspect.readResponseShape(base, method ?? 'execute')) ??
            (await Introspect.readBaseResponse(base, target, method, depth + 1))
          if (shape) return shape
        }
      }
    }

    return null
  }

  /** Second level: the errors of the services the caller calls. */
  static async readDependencies(
    source: ts.SourceFile,
    target: { file: string; method?: string },
  ): Promise<IntrospectedError[]> {
    const members = Introspect.classesOf(source)
    if (members.size === 0) return []

    const imports = Introspect.collectImports(source)
    const scopes = Introspect.scopeOf(source, target.method)
    const errors: IntrospectedError[] = []
    const visited = new Set<string>()

    const calls = scopes.flatMap((scope) => Introspect.callsOf(scope, members))
    for (const { type, method } of calls) {
      const specifier = imports.get(type)
      if (!specifier) continue

      const file = Introspect.implementationOf(specifier, target.file)
      if (!file) continue

      const key = `${file}#${method}`
      if (visited.has(key)) continue
      visited.add(key)

      const dependency = await Introspect.parseFile(file)
      if (!dependency) continue

      // In a service the whole file is the scope: `checkTableAccess` delegates to
      // four private methods, and they are the ones that throw `TABLE_PRIVATE` and
      // company. In a use-case with several public operations, however — the
      // extension ones — the restriction to the called method still applies, otherwise the
      // listing goes out documenting the removal errors.
      if (file.endsWith('.use-case.ts')) {
        errors.push(...Introspect.readErrors(dependency, method))
        continue
      }

      // In a service, only the called method and the private ones it reaches: an error from
      // another public method would be documented on every route that injects the
      // service. A method the service inherits (not found in the file) falls back to the
      // whole file, which is the conservative reading.
      for (const scope of Introspect.scopeOf(dependency, method, {
        strict: true,
      })) {
        errors.push(...Introspect.readErrors(scope))
      }
    }

    return errors
  }
}

export type RouteIntrospection = {
  file: string
  /** The controller directory, relative to the swept root. Registry key. */
  directory: string
  method: string
  path: string
  handler: string
  action: string
  middlewares: MiddlewareUse[]
  body?: ValidatorReference
  query?: ValidatorReference
  params?: ValidatorReference
  successStatus?: number
  /** `send()` without an argument: 200 without a body, like `sign-in`. */
  emptyBody: boolean
  /** `send(null)`: the body is the JSON `null`. */
  nullBody: boolean
  /** The body is a file (`this.http.sendCsv` or `sendZip`). */
  sendsFile: boolean
  /** The response is a redirect. */
  redirects: boolean
  /** The shape of the object the controller sends directly, when there is one. */
  sentShape?: SchemaObject
  /** The identifier cited in `options.schema`, while it exists. */
  schemaRef?: string
  docs?: OperationDocs
  /** `docs.body` when declared as a validator. */
  declaredBody?: ValidatorReference
  /** `docs.body` when declared as a raw JSON Schema. */
  declaredBodySchema?: SchemaObject
  response?: ResponseShape
  errors: IntrospectedError[]
  warnings: string[]
}

const HTTP_DECORATORS: ReadonlySet<string> = new Set([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
])

type DeclaredDocs = {
  docs: OperationDocs
  /** `body` stays out of `literalOf`: it can be an identifier. */
  body?: { identifier?: string; schema?: SchemaObject }
}

/** The `t(...)` key becomes the contract's pt-BR sentence, through the backend catalog. */
const i18n = getInstanceByToken(I18nService)

const TRANSLATOR_FILE = /(?:\/_shared\.[^/]+|\/app\/exceptions\/[^/]+)\.ts$/

const translatorSources = new Map<string, ts.SourceFile | null>()
