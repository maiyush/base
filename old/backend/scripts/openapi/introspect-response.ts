import ts from 'typescript'

import type { SchemaObject } from '#core/openapi/types'

import { IntrospectSyntax, ARRAY_TYPE_NAMES } from './introspect-syntax'
import { DOMAIN, type Scope, TypeResolver } from './type-resolver'

/**
 * The response shape of each route: what the use-case returns, resolved through the
 * type (envelope, collection, paginated, domain item).
 */
export class IntrospectResponse extends IntrospectSyntax {
  /**
   * The envelope of a response that is an object declared inline.
   *
   * `{ meta, data: X[] }` is a page, even when the use-case does not use
   * `Paginated<T>` — that is the case of `logger/errors`, whose `Result` describes the same
   * envelope under another name. Recognizing it by shape makes the listing keep
   * `data`/`meta` instead of going out as the loose resource.
   */
  static async envelopeOf(
    node: ts.TypeLiteralNode,
    scope: Scope,
  ): Promise<ResponseShape | null> {
    const data = IntrospectResponse.propertyNamed(node, 'data')
    if (!data || !IntrospectResponse.isArrayLike(data.type)) return null

    let kind: 'paginated' | 'wrapped' | null = null
    if (IntrospectResponse.propertyNamed(node, 'meta')) kind = 'paginated'
    if (!kind && node.members.length === 1) kind = 'wrapped'
    if (!kind) return null

    // A domain item comes back without a schema, on purpose: whoever describes it is the
    // registry, with the `omit` and the preloaded relations. An item that only exists
    // in that response — a dropdown option, a report row — has no
    // entry in the registry, and the declared type is the best description there is.
    if (await IntrospectResponse.isDomainItem(data.type, scope)) return { kind }

    const schema = await RESOLVER.toSchema(node, scope)
    if (!IntrospectResponse.describes(schema)) return { kind }

    return { kind, schema }
  }

  /** Is the element of `X[]` an `entity`/`model` type? */
  static async isDomainItem(
    node: ts.TypeNode | undefined,
    scope: Scope,
  ): Promise<boolean> {
    if (!node) return false

    let element: ts.TypeNode | undefined
    if (ts.isArrayTypeNode(node)) element = node.elementType
    if (ts.isTypeReferenceNode(node)) element = node.typeArguments?.[0]
    if (!element || !ts.isTypeReferenceNode(element)) return false

    return IntrospectResponse.isDomainType(element, scope)
  }

  /**
   * A schema that says nothing — an open object with no property — does not beat the
   * registry. It is what is left when the traversal stops at a domain type, and
   * publishing it would erase the entity from the documentation.
   */
  static describes(schema: SchemaObject | undefined): boolean {
    if (!schema) return false

    if (schema.type === 'array') {
      const items = schema.items
      if (typeof items !== 'object' || items === null || Array.isArray(items)) {
        return false
      }
      return IntrospectResponse.describes(items)
    }

    const properties = schema.properties
    if (typeof properties !== 'object' || properties === null) return false

    return Object.keys(properties).length > 0
  }

  static async collectionOf(
    node: ts.TypeNode,
    scope: Scope,
  ): Promise<ResponseShape> {
    if (await IntrospectResponse.isDomainItem(node, scope))
      return { kind: 'collection' }

    const schema = await RESOLVER.toSchema(node, scope)
    if (!IntrospectResponse.describes(schema)) return { kind: 'collection' }

    return { kind: 'collection', schema }
  }

  /**
   * `Merge<A, B>` — the helper this project uses instead of the intersection.
   *
   * When A is a domain entity, whoever describes its body is still
   * the registry: expanding `User` structurally would bring `password`
   * back, which is exactly what the registry's `omit` prevents. B's fields
   * go on top, because only they are new — that is the case of `/profile`, which is the
   * user plus `capabilities` and `groupIds`.
   *
   * When A is not a domain type — `MigrationPlanView`, `JobView` — there is no registry
   * to look up, and the structural merge is the whole description.
   */
  static async classifyMerge(
    node: ts.TypeReferenceNode,
    scope: Scope,
    depth: number,
  ): Promise<ResponseShape> {
    const args = node.typeArguments ?? []
    const [base, ...rest] = args

    if (!base) return { kind: 'named' }
    if (!(await IntrospectResponse.isDomainType(base, scope))) {
      const schema = await RESOLVER.toSchema(node, scope)
      if (!IntrospectResponse.describes(schema)) return { kind: 'named' }

      return { kind: 'literal', schema }
    }

    if (rest.length === 0)
      return IntrospectResponse.classify(base, scope, depth + 1)

    const properties: Record<string, SchemaObject> = {}

    for (const extra of rest) {
      const schema = await RESOLVER.toSchema(extra, scope)
      const own = schema.properties
      if (typeof own !== 'object' || own === null) continue
      Object.assign(properties, own)
    }

    if (Object.keys(properties).length === 0)
      return IntrospectResponse.classify(base, scope, depth + 1)

    return { kind: 'named', extra: { type: 'object', properties } }
  }

  /**
   * `Omit<Entity, 'x'>` is still the entity. Without unwrapping, the
   * `Merge<Omit<Menu, 'parent' | 'table'>, { ... }>` of `menu/show` was read
   * as an anonymous structure and the response went out with three fields instead of
   * nineteen — `Omit` does not resolve anywhere, so the domain check
   * said "no" to an entity.
   */
  static async isDomainType(
    node: ts.TypeNode,
    scope: Scope,
    depth = 0,
  ): Promise<boolean> {
    if (!ts.isTypeReferenceNode(node)) return false

    const name = node.typeName.getText()

    if (TYPE_WRAPPERS.has(name)) {
      const [inner] = node.typeArguments ?? []
      if (!inner) return false
      return IntrospectResponse.isDomainType(inner, scope, depth)
    }

    const resolved = await RESOLVER.alias(name, scope)
    if (!resolved) return false
    if (DOMAIN.test(resolved.scope.file)) return true
    if (depth > 4) return false

    // A local alias that wraps an entity — `type FileChange = Merge<Storage,
    // ...>`. Whoever describes the body is still the registry.
    return IntrospectResponse.isDomainType(
      resolved.node,
      resolved.scope,
      depth + 1,
    )
  }

  static async classify(
    node: ts.TypeNode,
    scope: Scope,
    depth = 0,
  ): Promise<ResponseShape> {
    if (depth > 6) return { kind: 'named' }

    if (ts.isArrayTypeNode(node))
      return IntrospectResponse.collectionOf(node, scope)

    // `A & { ... }` is the intersection `Merge` replaces; the extensions still
    // use it (`RepositoryInstallResult`). Same treatment.
    if (ts.isIntersectionTypeNode(node)) {
      const [base] = node.types
      if (base && (await IntrospectResponse.isDomainType(base, scope))) {
        return IntrospectResponse.classify(base, scope, depth + 1)
      }

      const schema = await RESOLVER.toSchema(node, scope)
      if (!IntrospectResponse.describes(schema)) return { kind: 'named' }

      return { kind: 'literal', schema }
    }

    if (ts.isTypeLiteralNode(node)) {
      const envelope = await IntrospectResponse.envelopeOf(node, scope)
      if (envelope) return envelope

      const schema = await RESOLVER.toSchema(node, scope)
      if (!IntrospectResponse.describes(schema)) return { kind: 'named' }

      return { kind: 'literal', schema }
    }

    if (ts.isTypeReferenceNode(node)) {
      const name = node.typeName.getText()

      if (name === 'Paginated') return { kind: 'paginated' }
      if (ARRAY_TYPE_NAMES.has(name))
        return IntrospectResponse.collectionOf(node, scope)
      if (name === 'Merge')
        return IntrospectResponse.classifyMerge(node, scope, depth)

      // `Omit<Entity, 'x'>` is still the entity: whoever describes its body
      // is the registry, which already carries its own `omit`.
      if (name === 'Omit' || name === 'Partial') {
        const [base] = node.typeArguments ?? []
        if (base) return IntrospectResponse.classify(base, scope, depth + 1)
      }

      const known = NAMED_SHAPES[name]
      if (known) return known

      const resolved = await RESOLVER.alias(name, scope)
      if (!resolved) return { kind: 'named' }
      if (DOMAIN.test(resolved.scope.file)) return { kind: 'named' }

      return IntrospectResponse.classify(
        resolved.node,
        resolved.scope,
        depth + 1,
      )
    }

    const shape = NAMED_SHAPES[node.getText()]
    if (shape) return shape

    return { kind: 'named' }
  }

  /**
   * `Either<HTTPException, X>` -> X.
   *
   * The alias is resolved first: `import-table` declares
   * `type ImportTableResponse = Either<HTTPException, ImportTableResult>` in a
   * types file and uses the name in the method's return. Requiring the literal
   * `Either` there left the operation without a shape.
   */
  static async successArgument(
    node: ts.TypeNode,
    scope: Scope,
    depth = 0,
  ): Promise<{ node: ts.TypeNode; scope: Scope } | null> {
    if (depth > 4) return null
    if (!ts.isTypeReferenceNode(node)) return null

    const name = node.typeName.getText()

    if (name === 'Either') {
      const success = node.typeArguments?.[1]
      if (!success) return null
      return { node: success, scope }
    }

    const resolved = await RESOLVER.alias(name, scope)
    if (!resolved) return null

    return IntrospectResponse.successArgument(
      resolved.node,
      resolved.scope,
      depth + 1,
    )
  }

  /**
   * `type Response = Either<HTTPException, X>` -> the shape of X.
   *
   * It is the most honest signal there is to choose the envelope: almost every
   * use-case declares that alias, and it says what the operation really returns
   * — something the action name only approximates (`delete` returns `null` in menu and the
   * resource in notification).
   *
   * Those that do not declare it are the extensions', which have several operations
   * in a single class. For them the type is in the signature of the method the handler
   * calls, and that is where it is read from.
   */
  static async readResponseShape(
    source: ts.SourceFile,
    method?: string,
  ): Promise<ResponseShape | null> {
    const scope = await RESOLVER.scope(source.fileName)
    if (!scope) return null

    for (const statement of source.statements) {
      if (!ts.isTypeAliasDeclaration(statement)) continue
      if (statement.name.text !== 'Response') continue

      const success = await IntrospectResponse.successArgument(
        statement.type,
        scope,
      )
      if (!success) return null

      return IntrospectResponse.classify(success.node, success.scope)
    }

    if (!method) return null

    return IntrospectResponse.methodShape(source, scope, method)
  }

  /** `async list(...): Promise<Either<HTTPException, X[]>>` -> a forma de X[]. */
  static async methodShape(
    source: ts.SourceFile,
    scope: Scope,
    method: string,
  ): Promise<ResponseShape | null> {
    let declared: ts.TypeNode | undefined

    IntrospectResponse.walk(source, function (node) {
      if (declared) return
      if (!ts.isMethodDeclaration(node)) return
      if (node.name.getText() !== method) return
      if (!node.type) return
      if (!ts.isTypeReferenceNode(node.type)) return
      if (node.type.typeName.getText() !== 'Promise') return

      declared = node.type.typeArguments?.[0]
    })

    if (!declared) return null

    const success = await IntrospectResponse.successArgument(declared, scope)
    if (!success) return null

    return IntrospectResponse.classify(success.node, success.scope)
  }
}

/** The response shape, read from the use-case return type. */
export type ResponseShape =
  | { kind: 'empty' }
  | { kind: 'null' }
  | { kind: 'file' }
  | { kind: 'redirect' }
  | { kind: 'literal'; schema: SchemaObject }
  | { kind: 'wrapped'; schema?: SchemaObject }
  | { kind: 'collection'; schema?: SchemaObject }
  | { kind: 'paginated'; schema?: SchemaObject }
  | { kind: 'named'; extra?: SchemaObject }

export const NAMED_SHAPES: Readonly<Record<string, ResponseShape>> = {
  null: { kind: 'null' },
  void: { kind: 'empty' },
  undefined: { kind: 'empty' },
  Readable: { kind: 'file' },
  Buffer: { kind: 'file' },
}

export const RESOLVER = TypeResolver.createResolver(
  process.cwd(),
  (file: string) => IntrospectResponse.parseFile(file),
)

export const TYPE_WRAPPERS: ReadonlySet<string> = new Set([
  'Omit',
  'Partial',
  'Pick',
  'Readonly',
  // `Merge<Entity, { extra }>` is also the entity: the first argument
  // rules. Without this, `FileChange = Merge<Storage, { downloadUrl, deleted }>`
  // inside an envelope was read as an anonymous structure, the traversal stopped
  // at `Storage` and the listing went out with two fields instead of sixteen.
  'Merge',
])
