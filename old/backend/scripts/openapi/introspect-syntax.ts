import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, relative, resolve as resolvePath } from 'node:path'

import type { JsonObject, JsonValue } from '@lowcodejs/shared'
import ts from 'typescript'

import type { SchemaObject } from '#core/openapi/types'
import HTTPException from '#exceptions/http.exception'

import { ALIAS_OF_FOLDER, TypeResolver } from './type-resolver'

export type MiddlewareUse = {
  name: string
  /** Literal arguments of the call, when readable. */
  args: unknown[]
}

export type ValidatorPart = 'params' | 'query' | 'body'

export type IntrospectedError = {
  status: number
  code: string
  message: string
}

/**
 * The syntax reading of the OpenAPI introspector: file, import,
 * decorator, literal, handler body and middleware. Without resolving types or
 * responses; it is the base of `IntrospectResponse` and `Introspect`.
 */
export class IntrospectSyntax {
  /** The errors without repeating `status:code`; the first of each pair stays. */
  static dedupErrors(
    errors: ReadonlyArray<IntrospectedError>,
  ): IntrospectedError[] {
    const seen = new Set<string>()
    return errors.filter((error) => {
      const key = `${error.status}:${error.code}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }

  /**
   * Calls each `HTTPException` factory with an empty message and `code` and
   * keeps the `status` it returns. The `code` has no default: only the literal
   * written in the call goes into the contract.
   */
  static factoryStatus(): Record<string, number> {
    const statuses: Record<string, number> = {}

    for (const name of Object.getOwnPropertyNames(HTTPException)) {
      if (name === 'prototype' || name === 'length' || name === 'name') continue

      const factory: unknown = Reflect.get(HTTPException, name)
      if (typeof factory !== 'function') continue

      try {
        const instance: unknown = Reflect.apply(factory, HTTPException, [
          '',
          '',
        ])
        if (instance instanceof HTTPException) statuses[name] = instance.status
      } catch {
        // Fabrica com assinatura diferente do esperado: ignorada, nao adivinhada.
      }
    }

    return statuses
  }

  // ---------------------------------------------------------------------------
  // AST utilities
  // ---------------------------------------------------------------------------
  static async parseFile(file: string): Promise<ts.SourceFile | null> {
    try {
      const source = await readFile(file, 'utf-8')
      return ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
    } catch {
      return null
    }
  }

  static parseFileSync(file: string): ts.SourceFile | null {
    try {
      const source = readFileSync(file, 'utf-8')
      return ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
    } catch {
      return null
    }
  }

  static walk(node: ts.Node, visit: (node: ts.Node) => void): void {
    visit(node)
    ts.forEachChild(node, (child) => IntrospectSyntax.walk(child, visit))
  }

  /** Identifier -> import specifier map. */
  static collectImports(source: ts.SourceFile): Map<string, string> {
    const imports = new Map<string, string>()

    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement)) continue
      if (!ts.isStringLiteral(statement.moduleSpecifier)) continue

      const specifier = statement.moduleSpecifier.text
      const clause = statement.importClause
      if (!clause) continue

      if (clause.name) imports.set(clause.name.text, specifier)

      const bindings = clause.namedBindings
      if (bindings && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          imports.set(element.name.text, specifier)
        }
      }
    }

    return imports
  }

  /**
   * The literal the expression represents, in JSON vocabulary: literal, array,
   * object, or string concatenation (which is how Prettier breaks a
   * long description).
   *
   * Returns `undefined` for what is not a literal — a value built in a variable is not
   * guessed, and the caller decides whether that is a warning.
   */
  static literalOf(node: ts.Expression): JsonValue {
    if (ts.isStringLiteralLike(node)) return node.text
    if (ts.isNumericLiteral(node)) return Number(node.text)
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false
    if (node.kind === ts.SyntaxKind.NullKeyword) return null

    if (ts.isArrayLiteralExpression(node)) {
      return node.elements.map((element) => IntrospectSyntax.literalOf(element))
    }

    if (ts.isObjectLiteralExpression(node)) {
      const value: JsonObject = {}

      for (const property of node.properties) {
        if (!ts.isPropertyAssignment(property)) continue
        const key = property.name.getText().replace(/['"]/g, '')
        value[key] = IntrospectSyntax.literalOf(property.initializer)
      }

      return value
    }

    // `'part one ' + 'part two'`
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.PlusToken
    ) {
      const left = IntrospectSyntax.literalOf(node.left)
      const right = IntrospectSyntax.literalOf(node.right)
      if (typeof left === 'string' && typeof right === 'string') {
        return left + right
      }
      return undefined
    }

    // `AREA_CAPABILITY.MANAGE_USERS` -> 'MANAGE_USERS'. The project's enum is an
    // `as const` object whose value equals the key (`shared/src/records`), so
    // reading the member name returns the value without executing anything.
    //
    // Only an UPPER_CASE member: without that cut, any property read
    // went through as an enum, and `HTTPException.UnprocessableEntity(e.message, e.code)`
    // documented an error called `code` in the public contract.
    if (ts.isPropertyAccessExpression(node)) {
      const member = node.name.text
      if (!/^[A-Z][A-Z0-9_]*$/.test(member)) return undefined
      return member
    }

    return undefined
  }

  /**
   * The property of an object literal, accepting the shorthand form.
   *
   * `{ onRequest, schema }` is how the `installation-import` controllers
   * reuse the hoisted chain. Reading only `key: value` left the routes there
   * with no middleware at all — and therefore documented as public.
   */
  static propertyOf(
    node: ts.ObjectLiteralExpression,
    name: string,
  ): ts.Expression | undefined {
    for (const property of node.properties) {
      if (ts.isShorthandPropertyAssignment(property)) {
        if (property.name.text !== name) continue
        return property.name
      }

      if (!ts.isPropertyAssignment(property)) continue
      if (property.name.getText().replace(/['"]/g, '') !== name) continue
      return property.initializer
    }

    return undefined
  }

  static decoratorsOf(node: ts.Node): readonly ts.Decorator[] {
    if (!ts.canHaveDecorators(node)) return []
    return ts.getDecorators(node) ?? []
  }

  /** `@X(arg)` -> `{ name: 'X', argument }`. */
  static decoratorCall(
    decorator: ts.Decorator,
  ): { name: string; argument?: ts.Expression } | undefined {
    const { expression } = decorator
    if (!ts.isCallExpression(expression)) return undefined
    if (!ts.isIdentifier(expression.expression)) return undefined

    return {
      name: expression.expression.text,
      argument: expression.arguments[0],
    }
  }

  // ---------------------------------------------------------------------------
  // Middleware
  // ---------------------------------------------------------------------------
  static expandMiddleware(
    node: ts.Expression,
    constants: Map<string, ts.Expression>,
    uses: MiddlewareUse[],
    depth = 0,
  ): void {
    // A constant chain pointing to a constant. The limit only exists so as not to
    // hang on a cycle TypeScript would already refuse.
    if (depth > 8) return

    if (ts.isArrayLiteralExpression(node)) {
      for (const element of node.elements) {
        IntrospectSyntax.expandMiddleware(element, constants, uses, depth + 1)
      }
      return
    }

    if (ts.isIdentifier(node)) {
      const constant = constants.get(node.text)
      if (constant) {
        IntrospectSyntax.expandMiddleware(constant, constants, uses, depth + 1)
        return
      }
      uses.push({ name: node.text, args: [] })
      return
    }

    if (!ts.isCallExpression(node)) return

    // `XMiddleware.hook(...)` (`backend-fastify.md` §1) names the same guard
    // as the older `XMiddleware(...)` adapter.
    let callee: ts.Expression = node.expression
    if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'hook') {
      callee = callee.expression
    }
    if (!ts.isIdentifier(callee)) return

    uses.push({
      name: callee.text,
      args: node.arguments.map((argument) =>
        IntrospectSyntax.literalOf(argument),
      ),
    })
  }

  /**
   * `onRequest` **and** `preHandler`: both carry guards, and the error they
   * return is a route error.
   *
   * Almost every guard lives in `onRequest`, which is the earliest possible. The one that
   * builds its key from the request **body** cannot: in `onRequest` the
   * body has not been parsed yet, so it goes down to `preHandler`. Reading only
   * `onRequest` left the login limiter's 429 out of the contract.
   */
  static readMiddlewares(
    options: ts.ObjectLiteralExpression,
    constants: Map<string, ts.Expression>,
  ): MiddlewareUse[] {
    const uses: MiddlewareUse[] = []

    for (const property of ['onRequest', 'preHandler']) {
      const chain = IntrospectSyntax.propertyOf(options, property)
      if (!chain) continue

      IntrospectSyntax.expandMiddleware(chain, constants, uses)
    }

    return uses
  }

  /**
   * The shape of an object literal, by the type of each value sent.
   *
   * Returns `null` when there is a **spread**: `send({ ...toResponse(user), capabilities })`
   * sends more than what is written there, and publishing only what is written
   * would erase the whole user from the `/profile` documentation. In that case whoever
   * decides is the use-case type again.
   */
  static shapeOfLiteral(node: ts.ObjectLiteralExpression): SchemaObject | null {
    const properties: Record<string, SchemaObject> = {}

    for (const property of node.properties) {
      if (ts.isSpreadAssignment(property)) return null

      // `send({ count })` — the name is there, the type is not.
      if (ts.isShorthandPropertyAssignment(property)) {
        properties[property.name.text] = {}
        continue
      }

      if (!ts.isPropertyAssignment(property)) continue

      const name = property.name.getText().replace(/['"]/g, '')
      properties[name] = IntrospectSyntax.typeOfExpression(property.initializer)
    }

    if (Object.keys(properties).length === 0) return null

    // Open for the same reason as the resolver: the controller may send more than
    // the literal shows, and a closed schema erases the difference.
    return { type: 'object', properties, additionalProperties: true }
  }

  static typeOfExpression(node: ts.Expression): SchemaObject {
    if (ts.isStringLiteralLike(node)) return { type: 'string' }
    if (ts.isNumericLiteral(node)) return { type: 'number' }
    if (node.kind === ts.SyntaxKind.TrueKeyword) return { type: 'boolean' }
    if (node.kind === ts.SyntaxKind.FalseKeyword) return { type: 'boolean' }
    if (ts.isObjectLiteralExpression(node)) {
      return (
        IntrospectSyntax.shapeOfLiteral(node) ?? {
          type: 'object',
          additionalProperties: true,
        }
      )
    }
    if (ts.isArrayLiteralExpression(node)) {
      return {
        type: 'array',
        items: { type: 'object', additionalProperties: true },
      }
    }

    // A value coming from a variable: the field exists, its type is not here.
    return {}
  }

  /**
   * `response.status(N).send(X)` — the pair that says everything about the output.
   *
   * The **2xx** status is the success one. A 4xx/5xx status here is an error the
   * controller itself emits without going through the use-case, and the object sent
   * carries a literal `code`, so it goes into the contract like any domain
   * error.
   *
   * And `send()` **without an argument** is the only way to know the body is empty:
   * `sign-in` returns 200 without a body — the tokens go in a cookie —, but its
   * use-case declares `Either<HTTPException, Entity>`. Believing the use-case type
   * there would document a user that is never sent.
   */
  static readStatusSend(call: ts.CallExpression, findings: BodyFindings): void {
    const callee = call.expression
    if (!ts.isPropertyAccessExpression(callee)) return
    if (callee.name.text !== 'send') return

    const inner = callee.expression
    if (!ts.isCallExpression(inner)) return

    const statusCallee = inner.expression
    if (!ts.isPropertyAccessExpression(statusCallee)) return
    if (statusCallee.name.text !== 'status') return

    const status = IntrospectSyntax.literalOf(
      inner.arguments[0] ?? ts.factory.createNull(),
    )
    if (typeof status !== 'number') return

    if (status < 400) {
      findings.successStatus = status

      const [sent] = call.arguments
      if (!sent) {
        findings.emptyBody = true
        return
      }

      // `send(null)` writes the JSON `null`, not an empty body.
      if (sent.kind === ts.SyntaxKind.NullKeyword) {
        findings.nullBody = true
        return
      }

      // `send({ ok: true })` — the controller builds the response right there, and the
      // use-case type does not describe it. `notification/delete` returns the notification
      // in the `Either` and sends `{ ok: true }`; what goes on the wire is the second.
      if (ts.isObjectLiteralExpression(sent)) {
        const shape = IntrospectSyntax.shapeOfLiteral(sent)
        if (shape) findings.sentShape = shape
      }

      return
    }

    const payload = call.arguments[0]
    if (!payload || !ts.isObjectLiteralExpression(payload)) return

    const value = IntrospectSyntax.literalOf(payload)
    if (typeof value !== 'object' || value === null) return

    const code: unknown = Reflect.get(value, 'code')
    if (typeof code !== 'string') return

    let message = ''
    const declared: unknown = Reflect.get(value, 'message')
    if (typeof declared === 'string') message = declared

    findings.errors.push({ status, code, message })
  }

  /**
   * The validated parts the handler declares in its `request` type:
   * `FastifyRequest<ValidatedBody<typeof X>>` (also `ValidatedQuery`,
   * `ValidatedParams`) or `FastifyRequest<ValidatedParts<typeof X, 'params' | 'body'>>`,
   * the validator whose keys are the parts. It is the only place the route names its
   * validator: the kernel validates by the generated schema (`backend-fastify.md` §2).
   */
  static validatedParts(node: ts.Node): BodyFindings['validators'] {
    if (!ts.isMethodDeclaration(node)) return []
    const request = node.parameters[0]?.type
    if (!request || !ts.isTypeReferenceNode(request)) return []
    const [generic] = request.typeArguments ?? []
    if (!generic || !ts.isTypeReferenceNode(generic)) return []

    const helper = generic.typeName.getText()
    const [query, keys] = generic.typeArguments ?? []
    if (!query || !ts.isTypeQueryNode(query)) return []
    const name = query.exprName.getText()

    const slot = VALIDATED_SLOTS[helper]
    if (slot) return [{ slot, name }]
    if (helper !== VALIDATED_PARTS || !keys) return []

    const literals: Array<ts.TypeNode> = []
    if (ts.isUnionTypeNode(keys)) literals.push(...keys.types)
    else literals.push(keys)
    return literals.flatMap((literal) => {
      if (!ts.isLiteralTypeNode(literal)) return []
      if (!ts.isStringLiteral(literal.literal)) return []
      const part = REQUEST_SOURCES[literal.literal.text]
      if (!part) return []
      return [{ slot: part, name, part }]
    })
  }

  static readBody(node: ts.Node, members: Map<string, string>): BodyFindings {
    const findings: BodyFindings = {
      validators: IntrospectSyntax.validatedParts(node),
      emptyBody: false,
      nullBody: false,
      errors: [],
      dependencies: [],
      sendsFile: false,
      redirects: false,
    }

    IntrospectSyntax.walk(node, function (child) {
      if (!ts.isCallExpression(child)) return

      IntrospectSyntax.readStatusSend(child, findings)

      const callee = child.expression
      if (!ts.isPropertyAccessExpression(callee)) return

      // `this.http.sendCsv(response, name, data)` and `sendZip`, the same contract.
      if (callee.name.text === 'sendCsv' || callee.name.text === 'sendZip') {
        findings.sendsFile = true
        return
      }

      // `response.redirect('/documentation')` — 302, no body.
      if (callee.name.text === 'redirect') {
        findings.redirects = true
        return
      }

      // `this.channelUseCase.execute(...)` — which dependency this handler uses.
      const owner = callee.expression
      if (ts.isPropertyAccessExpression(owner)) {
        if (owner.expression.kind === ts.SyntaxKind.ThisKeyword) {
          const type = members.get(owner.name.text)
          if (type) {
            findings.dependencies.push({ type, method: callee.name.text })
          }
        }
      }
    })

    return findings
  }

  /** Name of the injected property -> name of its type, read from the constructor. */
  static constructorMembers(node: ts.ClassDeclaration): Map<string, string> {
    const members = new Map<string, string>()

    for (const member of node.members) {
      if (!ts.isConstructorDeclaration(member)) continue

      for (const parameter of member.parameters) {
        if (!ts.isIdentifier(parameter.name)) continue
        if (!parameter.type) continue
        members.set(parameter.name.text, parameter.type.getText())
      }
    }

    return members
  }

  /**
   * Module-scope constants, to expand `onRequest: GUARDS`.
   *
   * `senhas.controller.ts` hoists the chain into a constant because it repeats it on
   * several routes. Without expanding, they would go out with no authentication nor 401 in the
   * contract — documenting as public a route that is not.
   */
  static collectConstants(source: ts.SourceFile): Map<string, ts.Expression> {
    const constants = new Map<string, ts.Expression>()

    for (const statement of source.statements) {
      if (!ts.isVariableStatement(statement)) continue

      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue
        if (!declaration.initializer) continue
        constants.set(declaration.name.text, declaration.initializer)
      }
    }

    return constants
  }

  /** Import specifier -> `.ts` file, relative or through an alias. */
  static moduleFileOf(specifier: string, from: string): string | null {
    return TypeResolver.targetOf(specifier, from, process.cwd())
  }

  /**
   * The guard chain constants that live **in another module**.
   *
   * `collectConstants` only sees its own file. When three controllers of the
   * same tool share the chain in a `_shared.middleware.ts`, the
   * identifier reached `expandMiddleware` with no value at all and the routes
   * went out documented as public -- without `security`, without 401 and without 403.
   *
   * Only resolves what shows up **in `onRequest` position** and has no local value:
   * opening every import of every controller would mean sweeping the whole backend to
   * find half a dozen constants.
   */
  static async collectSharedGuards(
    source: ts.SourceFile,
    imports: ReadonlyMap<string, string>,
    file: string,
    local: ReadonlyMap<string, ts.Expression>,
  ): Promise<Map<string, ts.Expression>> {
    const pending = new Set<string>()

    IntrospectSyntax.walk(source, function (node) {
      if (!ts.isObjectLiteralExpression(node)) return
      const onRequest = IntrospectSyntax.propertyOf(node, 'onRequest')
      if (!onRequest) return

      const candidates: ts.Expression[] = [onRequest]
      if (ts.isArrayLiteralExpression(onRequest)) {
        candidates.push(...onRequest.elements)
      }

      for (const candidate of candidates) {
        if (!ts.isIdentifier(candidate)) continue
        if (local.has(candidate.text)) continue
        if (!imports.has(candidate.text)) continue
        pending.add(candidate.text)
      }
    })

    const found = new Map<string, ts.Expression>()

    for (const name of pending) {
      const target = IntrospectSyntax.moduleFileOf(
        imports.get(name) ?? '',
        file,
      )
      if (!target) continue

      const sharedSource = await IntrospectSyntax.parseFile(target)
      if (!sharedSource) continue

      const value = IntrospectSyntax.collectConstants(sharedSource).get(name)
      if (value) found.set(name, value)
    }

    return found
  }

  // ---------------------------------------------------------------------------
  // Specifier resolution
  // ---------------------------------------------------------------------------

  /**
   * `'../_shared.validator'` seen from `app/features/user/base/create/`
   * becomes `'#features/user/base/_shared.validator'`.
   *
   * The generated file lives in another directory, so a relative specifier
   * would point to the wrong place. An alias resolves at runtime through
   * `package.json#imports`.
   */
  static toAlias(specifier: string, fromFile: string, root: string): string {
    if (!specifier.startsWith('.')) return specifier

    const absolute = resolvePath(dirname(fromFile), specifier)
    const fromRoot = relative(root, absolute)

    for (const [prefix, alias] of ALIAS_OF_FOLDER) {
      if (fromRoot.startsWith(prefix)) {
        return alias + fromRoot.slice(prefix.length)
      }
    }

    return fromRoot
  }

  /** The methods of the exported class, by name. */
  static methodsOf(source: ts.Node): Map<string, ts.MethodDeclaration> {
    const methods = new Map<string, ts.MethodDeclaration>()

    IntrospectSyntax.walk(source, function (node) {
      if (!ts.isMethodDeclaration(node)) return
      methods.set(node.name.getText(), node)
    })

    return methods
  }

  /** The names `scope` calls as `this.name(...)` (class method). */
  static ownCallsOf(scope: ts.Node): Set<string> {
    const names = new Set<string>()

    IntrospectSyntax.walk(scope, function (node) {
      if (!ts.isCallExpression(node)) return

      const callee = node.expression
      if (!ts.isPropertyAccessExpression(callee)) return
      if (callee.expression.kind !== ts.SyntaxKind.ThisKeyword) return

      names.add(callee.name.text)
    })

    return names
  }

  /** How many public methods the exported class declares. */
  static publicMethods(source: ts.Node): number {
    let count = 0

    IntrospectSyntax.walk(source, function (node) {
      if (!ts.isMethodDeclaration(node)) return

      let modifiers: readonly ts.ModifierLike[] = []
      if (ts.canHaveModifiers(node)) modifiers = ts.getModifiers(node) ?? []

      const hidden = modifiers.some(function (modifier) {
        if (modifier.kind === ts.SyntaxKind.PrivateKeyword) return true
        return modifier.kind === ts.SyntaxKind.ProtectedKeyword
      })

      if (!hidden) count += 1
    })

    return count
  }

  // Where the domain types live: `DOMAIN`, from `type-resolver`. An alias that comes
  // from there is **not** resolved: an entity response is the serialized model,
  // and whoever describes it is the registry in `app/core/openapi/response.ts` — with the `omit`
  // that keeps the password hash out of the contract. Resolving `User` here would bring
  // `password` back.
  //
  // An alias declared in the use-case itself (`Result`, `SetupStepOutput`,
  // `MigrationPlanView`), on the other hand, is a **view** type: it exists only to describe that
  // response, and resolving it is the only way to document it.
  static propertyNamed(
    node: ts.TypeLiteralNode,
    name: string,
  ): ts.PropertySignature | undefined {
    for (const member of node.members) {
      if (!ts.isPropertySignature(member)) continue
      if (member.name.getText().replace(/['"]/g, '') !== name) continue
      return member
    }

    return undefined
  }

  static isArrayLike(node: ts.TypeNode | undefined): boolean {
    if (!node) return false
    if (ts.isArrayTypeNode(node)) return true
    if (!ts.isTypeReferenceNode(node)) return false
    return ARRAY_TYPE_NAMES.has(node.typeName.getText())
  }

  // ---------------------------------------------------------------------------
  // Entrada
  // ---------------------------------------------------------------------------
  static joinPath(prefix: string, url: string): string {
    const clean = (value: string): string => value.replace(/^\/+|\/+$/g, '')
    const segments = [clean(prefix), clean(url)].filter(Boolean).join('/')

    if (!segments) return '/'
    return `/${segments}`.replace(/:([A-Za-z0-9_]+)/g, '{$1}')
  }

  /**
   * The `this.<prop>.<method>()` calls of a snippet, with the type of each
   * property resolved through the constructor.
   */
  static callsOf(
    scope: ts.Node,
    members: ReadonlyMap<string, string>,
  ): Array<{ type: string; method: string }> {
    const calls: Array<{ type: string; method: string }> = []

    IntrospectSyntax.walk(scope, function (node) {
      if (!ts.isCallExpression(node)) return

      const callee = node.expression
      if (!ts.isPropertyAccessExpression(callee)) return

      const owner = callee.expression
      if (!ts.isPropertyAccessExpression(owner)) return
      if (owner.expression.kind !== ts.SyntaxKind.ThisKeyword) return

      const type = members.get(owner.name.text)
      if (!type) return

      calls.push({ type, method: callee.name.text })
    })

    return calls
  }

  static classesOf(source: ts.SourceFile): Map<string, string> {
    const members = new Map<string, string>()

    IntrospectSyntax.walk(source, function (node) {
      if (!ts.isClassDeclaration(node)) return
      for (const [name, type] of IntrospectSyntax.constructorMembers(node))
        members.set(name, type)
      // The dependency declared as a typed property (the `abstract readonly`
      // of a template method base): the base's `this.setting.x()` reaches the
      // service through it.
      for (const member of node.members) {
        if (!ts.isPropertyDeclaration(member)) continue
        if (!ts.isIdentifier(member.name) || !member.type) continue
        if (!ts.isTypeReferenceNode(member.type)) continue
        members.set(member.name.text, member.type.getText())
      }
    })

    return members
  }

  /**
   * The file of an injected type.
   *
   * The use-case injects the **contract** (`CsvExportContract`), and it is the
   * sibling implementation that throws — the project's DI convention pairs
   * `<base>.contract.ts` with `<base>.service.ts`. Without that swap, following
   * the dependency would land on an abstract class with no `throw`.
   */
  static implementationOf(specifier: string, from: string): string | null {
    // The services are imported through an alias (`#services/...`), not through a relative
    // path, and `moduleFileOf` resolves both. Without the alias the descent stopped at the
    // use-case, and the errors of `TableAccessService`, `CsvExportService` and the
    // Setup guard were left out of the contract.
    const target = IntrospectSyntax.moduleFileOf(specifier, from)
    if (!target) return null

    if (target.endsWith('.contract.ts')) {
      return target.replace(/\.contract\.ts$/, '.service.ts')
    }

    if (target.endsWith('.use-case.ts')) return target
    if (target.endsWith('.service.ts')) return target
    // A middleware injected into another one (`requireUserId` of the
    // authentication middleware) is a class with no contract.
    if (target.endsWith('.middleware.ts')) return target

    return null
  }

  /** The class's string literal properties: `errorCode = 'X'`. */
  static propertyLiterals(node: ts.ClassDeclaration): Map<string, string> {
    const props = new Map<string, string>()

    for (const member of node.members) {
      if (!ts.isPropertyDeclaration(member)) continue
      if (!ts.isIdentifier(member.name)) continue
      if (!member.initializer) continue

      const value = IntrospectSyntax.literalOf(member.initializer)
      if (typeof value === 'string') props.set(member.name.text, value)
    }

    return props
  }
}

/**
 * Status of each factory, read by calling the factories themselves: a table written
 * by hand here would diverge the day someone changed the status of one.
 */
export const FACTORY_STATUS = IntrospectSyntax.factoryStatus()

// ---------------------------------------------------------------------------
// Payload and status
// ---------------------------------------------------------------------------

export const REQUEST_SOURCES: Readonly<
  Record<string, 'body' | 'query' | 'params'>
> = {
  body: 'body',
  query: 'query',
  params: 'params',
}

export type BodyFindings = {
  validators: Array<{
    slot: 'body' | 'query' | 'params'
    name: string
    part?: ValidatorPart
  }>
  successStatus?: number
  /** `send()` without an argument: the body is empty and the cookies are the effect. */
  emptyBody: boolean
  /** `send(null)`: the body is the JSON `null`. */
  nullBody: boolean
  /** Errors the controller itself emits, without going through the use-case. */
  errors: IntrospectedError[]
  /** Use-cases reached through `this.<prop>.<method>()` in this handler. */
  dependencies: Array<{ type: string; method: string }>
  /** `this.http.sendCsv(...)` — the body is a file. */
  sendsFile: boolean
  /** `response.redirect(...)` — the response is a 302 without a body. */
  redirects: boolean
  /** The shape of the object the controller sends directly, when there is one. */
  sentShape?: SchemaObject
}

/** The request type helpers of one part, by the part they validate. */
const VALIDATED_SLOTS: Readonly<Record<string, 'body' | 'query' | 'params'>> = {
  ValidatedBody: 'body',
  ValidatedQuery: 'query',
  ValidatedParams: 'params',
}

/** The request type helper of a validator whose keys are the parts. */
const VALIDATED_PARTS = 'ValidatedParts'

// ---------------------------------------------------------------------------
// `export const docs`
// ---------------------------------------------------------------------------

/**
 * `Array<T>` and `ReadonlyArray<T>` are the same list on the wire. Without the second, the
 * ruler's default `readonly` (`typescript.md` §7) took the response shape away
 * from whoever followed it.
 */
export const ARRAY_TYPE_NAMES: ReadonlySet<string> = new Set([
  'Array',
  'ReadonlyArray',
])
