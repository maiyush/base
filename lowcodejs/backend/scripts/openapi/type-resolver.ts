import { readFileSync } from 'node:fs'
import { dirname, resolve as resolvePath } from 'node:path'

import { Json } from '@lowcodejs/shared'
import type { JsonObject } from '@lowcodejs/shared'
import ts from 'typescript'

import type { SchemaObject } from '#core/openapi/types'

/**
 * Resolves a use-case's return type down to a JSON Schema.
 *
 * Without this, `type Response = Either<HTTPException, Result>` only says the
 * response has a name — and the operations would go out documented as an open
 * object, among them all the Setup Wizard ones, the import tools ones
 * and the row ones. The alias is in the same file, or one import
 * away; following it costs one traversal and returns the whole contract.
 *
 * What is **not** resolved — `typeof CONST`, a TypeScript generic, a library
 * type — becomes an open object instead of a guess.
 */

export type Scope = {
  file: string
  aliases: Map<string, ts.TypeNode>
  /**
   * Local name -> where it comes from. `exported` keeps the name **on the other side**:
   * the use-cases import `Menu as Entity`, and looking for `Entity` in
   * `entity.ts` finds nothing.
   */
  imports: Map<string, { file: string; exported: string }>
}

export class TypeResolver {
  /**
   * `imports` comes in the format `{"#x/*": {"development": "./x/*.ts", ...}}`; here
   * it becomes the pair `['#x/', 'x/']`, which is what the prefix match needs.
   */
  static readAliasPaths(): ReadonlyArray<readonly [string, string]> {
    const raw = readFileSync(
      resolvePath(process.cwd(), 'package.json'),
      'utf-8',
    )
    const parsed: unknown = JSON.parse(raw)

    let imports: unknown = undefined
    if (typeof parsed === 'object' && parsed !== null) {
      imports = Reflect.get(parsed, 'imports')
    }
    if (typeof imports !== 'object' || imports === null) return []

    return Object.entries(imports)
      .map(([alias, targets]: [string, unknown]): readonly [string, string] => {
        let target = ''
        if (typeof targets === 'object' && targets !== null) {
          const development: unknown = Reflect.get(targets, 'development')
          if (typeof development === 'string') target = development
        }
        return [
          alias.replace(/\*$/, ''),
          target.replace(/^\.\//, '').replace(/\*\.ts$/, ''),
        ]
      })
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
  }

  static targetOf(
    specifier: string,
    from: string,
    root: string,
  ): string | null {
    if (specifier.startsWith('.')) {
      return `${resolvePath(dirname(from), specifier)}.ts`
    }

    for (const [alias, folder] of ALIAS_PATHS) {
      if (specifier.startsWith(alias)) {
        return `${resolvePath(root, folder, specifier.slice(alias.length))}.ts`
      }
    }

    return null
  }

  static async scopeOf(
    file: string,
    root: string,
    read: (file: string) => Promise<ts.SourceFile | null>,
  ): Promise<Scope | null> {
    const cached = cache.get(file)
    if (cached !== undefined) return cached

    const source = await read(file)
    if (!source) {
      cache.set(file, null)
      return null
    }

    const aliases = new Map<string, ts.TypeNode>()
    const imports = new Map<string, { file: string; exported: string }>()

    for (const statement of source.statements) {
      if (ts.isTypeAliasDeclaration(statement)) {
        aliases.set(statement.name.text, statement.type)
        continue
      }

      if (!ts.isImportDeclaration(statement)) continue
      if (!ts.isStringLiteral(statement.moduleSpecifier)) continue

      const target = TypeResolver.targetOf(
        statement.moduleSpecifier.text,
        file,
        root,
      )
      if (!target) continue

      const bindings = statement.importClause?.namedBindings
      if (!bindings || !ts.isNamedImports(bindings)) continue

      for (const element of bindings.elements) {
        imports.set(element.name.text, {
          file: target,
          exported: element.propertyName?.text ?? element.name.text,
        })
      }
    }

    const scope: Scope = { file, aliases, imports }
    cache.set(file, scope)
    return scope
  }

  static createResolver(
    root: string,
    read: (file: string) => Promise<ts.SourceFile | null>,
  ): Resolver {
    async function alias(
      name: string,
      scope: Scope,
    ): Promise<{ node: ts.TypeNode; scope: Scope } | null> {
      const local = scope.aliases.get(name)
      if (local) return { node: local, scope }

      const imported = scope.imports.get(name)
      if (!imported) return null

      const other = await TypeResolver.scopeOf(imported.file, root, read)
      if (!other) return null

      const found = other.aliases.get(imported.exported)
      if (!found) return null

      return { node: found, scope: other }
    }

    /**
     * The traversal. `seen` keeps the aliases already opened in this descent: `Row`
     * references `Row` through the field values map, and without the lock the
     * resolution would not end.
     */
    async function convert(
      node: ts.TypeNode,
      scope: Scope,
      seen: Set<string>,
      depth: number,
    ): Promise<SchemaObject> {
      if (depth > 12) return { ...OPEN }

      if (ts.isParenthesizedTypeNode(node)) {
        return convert(node.type, scope, seen, depth + 1)
      }

      if (ts.isArrayTypeNode(node)) {
        return {
          type: 'array',
          items: await convert(node.elementType, scope, seen, depth + 1),
        }
      }

      if (ts.isUnionTypeNode(node)) return union(node, scope, seen, depth)
      if (ts.isTypeLiteralNode(node)) return object(node, scope, seen, depth)

      if (ts.isIntersectionTypeNode(node)) {
        return combine(node.types, scope, seen, depth)
      }

      if (ts.isLiteralTypeNode(node)) {
        if (ts.isStringLiteralLike(node.literal)) {
          return { type: 'string', enum: [node.literal.text] }
        }
        if (ts.isNumericLiteral(node.literal)) return { type: 'number' }
        if (node.literal.kind === ts.SyntaxKind.TrueKeyword) {
          return { type: 'boolean' }
        }
        if (node.literal.kind === ts.SyntaxKind.FalseKeyword) {
          return { type: 'boolean' }
        }
        return { ...OPEN }
      }

      if (ts.isTypeReferenceNode(node)) {
        return reference(node, scope, seen, depth)
      }

      const primitive = PRIMITIVES[node.getText()]
      if (primitive) return { ...primitive }

      return { ...OPEN }
    }

    async function union(
      node: ts.UnionTypeNode,
      scope: Scope,
      seen: Set<string>,
      depth: number,
    ): Promise<SchemaObject> {
      const nullable = node.types.some(function (member) {
        if (member.kind === ts.SyntaxKind.UndefinedKeyword) return true
        if (!ts.isLiteralTypeNode(member)) return false
        return member.literal.kind === ts.SyntaxKind.NullKeyword
      })

      const named = node.types.filter(function (member) {
        if (member.kind === ts.SyntaxKind.UndefinedKeyword) return false
        if (!ts.isLiteralTypeNode(member)) return true
        return member.literal.kind !== ts.SyntaxKind.NullKeyword
      })

      if (named.length === 0) return { type: 'null' }

      // A union of string literals is an enum: `'a' | 'b' | 'c'`.
      const literals = named.filter(
        function (member): member is ts.LiteralTypeNode {
          if (!ts.isLiteralTypeNode(member)) return false
          return ts.isStringLiteralLike(member.literal)
        },
      )

      if (literals.length === named.length && named.length > 1) {
        const values = literals.map(function (member) {
          const literal = member.literal
          if (ts.isStringLiteralLike(literal)) return literal.text
          return ''
        })

        const enumerated: SchemaObject = { type: 'string', enum: values }
        if (nullable) enumerated.nullable = true
        return enumerated
      }

      // A single member: it is that one. More than one, and not all string literals:
      // `anyOf`. Before, the union became the **first** member, and
      // `fast-json-stringify` coerced the rest into it -- `string | number` served the
      // number 1 as the string "1".
      // `nullable` only applies next to `type`: `{ nullable: true }` alone makes
      // ajv throw when compiling the serializer -- and `fast-json-stringify`
      // compiles it on every `anyOf`, so the whole route becomes a 500. `OPEN` already accepts
      // `null`; `$ref` and `anyOf` get `null` as one more member.
      const [single] = named
      if (named.length === 1 && single) {
        const only = await convert(single, scope, seen, depth + 1)
        if (!nullable) return only
        if (only.type) return { ...only, nullable: true }
        if (Object.keys(only).length === 0) return only
        return { anyOf: [only, { type: 'null' }] }
      }

      const members: SchemaObject[] = []
      for (const member of named) {
        members.push(await convert(member, scope, seen, depth + 1))
      }
      if (nullable) members.push({ type: 'null' })
      return { anyOf: members }
    }

    async function object(
      node: ts.TypeLiteralNode,
      scope: Scope,
      seen: Set<string>,
      depth: number,
    ): Promise<SchemaObject> {
      const properties: Record<string, SchemaObject> = {}

      for (const member of node.members) {
        // `[slug: string]: unknown` — what makes a row accept a dynamic field.
        if (ts.isIndexSignatureDeclaration(member)) continue

        if (!ts.isPropertySignature(member) || !member.type) continue

        const name = member.name.getText().replace(/['"]/g, '')
        properties[name] = await convert(member.type, scope, seen, depth + 1)
      }

      // Open **always**, and not only when there is an index signature. In Fastify the
      // `response` is a serialization whitelist: a closed object erases from the
      // response what the type did not foresee, and the runtime value almost always
      // carries more — a raw document, a spread, an export package.
      // The derivation describes the contract; it has no authority to restrict it.
      return { type: 'object', properties, additionalProperties: true }
    }

    /** Merges several objects into one. That is what `Merge<A, B>` means. */
    async function combine(
      nodes: readonly ts.TypeNode[],
      scope: Scope,
      seen: Set<string>,
      depth: number,
    ): Promise<SchemaObject> {
      const properties: Record<string, SchemaObject> = {}

      for (const node of nodes) {
        const schema = await convert(node, scope, seen, depth + 1)
        const own = schema.properties
        if (typeof own !== 'object' || own === null) continue

        Object.assign(properties, own)
      }

      return { type: 'object', properties, additionalProperties: true }
    }

    async function reference(
      node: ts.TypeReferenceNode,
      scope: Scope,
      seen: Set<string>,
      depth: number,
    ): Promise<SchemaObject> {
      const name = node.typeName.getText()
      const args = node.typeArguments ?? []

      if ((name === 'Array' || name === 'ReadonlyArray') && args[0]) {
        return {
          type: 'array',
          items: await convert(args[0], scope, seen, depth + 1),
        }
      }

      // The project's own `Merge<A, B>` (`shared/src/records/common.ts`), and
      // the intersection it replaces. Both mean the same flattened
      // object.
      const [first, second] = args
      if ((name === 'Merge' || name === 'Omit') && first && second) {
        if (name === 'Omit') {
          const base = await convert(first, scope, seen, depth + 1)
          return omit(base, second)
        }
        return combine(args, scope, seen, depth)
      }

      if (name === 'Partial' && args[0]) {
        return convert(args[0], scope, seen, depth + 1)
      }

      // `Record<string, X>` is a map: free key, value with a contract.
      if (name === 'Record' && args[1]) {
        return {
          type: 'object',
          additionalProperties: await convert(args[1], scope, seen, depth + 1),
        }
      }

      if (seen.has(name)) return { ...OPEN }

      const resolved = await alias(name, scope)
      if (!resolved) return { ...OPEN }
      if (DOMAIN.test(resolved.scope.file)) return { ...OPEN }

      const next = new Set(seen)
      next.add(name)

      return convert(resolved.node, resolved.scope, next, depth + 1)
    }

    /** `Omit<A, 'x' | 'y'>` — removes the named keys from the already converted object. */
    function omit(base: SchemaObject, keys: ts.TypeNode): SchemaObject {
      const own = base.properties
      if (typeof own !== 'object' || own === null) return base

      const removed = new Set<string>()
      const collect = function (node: ts.TypeNode): void {
        if (
          ts.isLiteralTypeNode(node) &&
          ts.isStringLiteralLike(node.literal)
        ) {
          removed.add(node.literal.text)
        }
      }

      collect(keys)
      if (ts.isUnionTypeNode(keys))
        for (const member of keys.types) collect(member)

      const kept: JsonObject = { ...Json.objectFrom(own) }
      for (const key of removed) delete kept[key]

      return { ...base, properties: kept }
    }

    return {
      alias,
      scope: (file) => TypeResolver.scopeOf(file, root, read),
      toSchema: (node, scope) => convert(node, scope, new Set(), 0),
    }
  }
}

/**
 * Project alias -> folder: the `#core/*`, `#services/*`... of
 * `package.json#imports`, read from there so a second table does not exist.
 *
 * Single source of the three alias tables: `introspect.ts` imports from here, and the
 * reverse path (folder -> alias) is DERIVED in `ALIAS_OF_FOLDER`, not
 * retyped.
 */
export const ALIAS_PATHS: ReadonlyArray<readonly [string, string]> =
  TypeResolver.readAliasPaths()

/** Folder -> alias, the inverse of `ALIAS_PATHS`. */
export const ALIAS_OF_FOLDER: ReadonlyArray<readonly [string, string]> =
  ALIAS_PATHS.map(([alias, folder]): readonly [string, string] => [
    folder,
    alias,
  ])

const cache = new Map<string, Scope | null>()

export type Resolver = {
  /** The type node behind a name, and the scope where it was found. */
  alias(
    name: string,
    scope: Scope,
  ): Promise<{ node: ts.TypeNode; scope: Scope } | null>
  scope(file: string): Promise<Scope | null>
  toSchema(node: ts.TypeNode, scope: Scope): Promise<SchemaObject>
}

const PRIMITIVES: Readonly<Record<string, SchemaObject>> = {
  string: { type: 'string' },
  number: { type: 'number' },
  boolean: { type: 'boolean' },
  Date: { type: 'string', format: 'date-time' },
  unknown: {},
  any: {},
}

/**
 * What the traversal does not resolve — `typeof CONST`, a generic, a library
 * type. **Without `type`**: `fast-json-stringify` coerces to the declared type,
 * and `SetupStepOutput.steps` is `typeof SETUP_STEPS`, a **list**. Declaring it
 * as an object returned it as `{"0": ...}`.
 */
const OPEN: SchemaObject = {}

/**
 * Where the domain types live (entities, models and the `core/response.ts` envelope).
 *
 * The traversal **stops** here, and that is not a limitation: an entity's
 * response is the serialized model, and whoever describes it is the registry in
 * `app/core/openapi/response.ts` — with the `omit` that keeps the password hash out of the
 * contract. Expanding `User` structurally inside a `{ user: User }`
 * published `password` on three routes; that is how this lock was born.
 */
export const DOMAIN = /app\/(core\/(entity|response)\.ts|models\/)/
