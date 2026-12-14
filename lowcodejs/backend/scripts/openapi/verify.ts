import 'reflect-metadata'

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { JsonObject } from '@lowcodejs/shared'
import build from 'fast-json-stringify'
import { ObjectId, type Document } from 'mongodb'

import { ModelRegistry } from '#core/define-model'
import type { AnyModelDefinition } from '#core/define-model'
import { RESPONSES } from '#core/openapi/response'
import type {
  ModelResource,
  RelationMap,
  SchemaObject,
} from '#core/openapi/types'
import { OpenApiDocs } from '#core/openapi/types'
import { TenantScope } from '#core/tenant-scope'
import { Database } from '#repositories/shared/database'
import { ModelCast } from '#repositories/shared/model-cast'
import { ModelEntity } from '#repositories/shared/model-entity'
import { RefLoader } from '#repositories/shared/ref-loader'
import { ScopedCollection } from '#repositories/shared/scoped-collection'

// A CLI script writes to the terminal streams, never `console` (tooling.md §4.1).
function writeOut(text: string): void {
  process.stdout.write(`${text}\n`)
}

function writeErr(text: string): void {
  process.stderr.write(`${text}\n`)
}

/**
 * Checks that the derived schema does not **alter** the response.
 *
 * `fast-json-stringify` coerces the value to the declared type: a `type: 'string'`
 * over a populated document returns `"[object Object]"`, a `type: 'object'`
 * over a list returns `{"0": ...}`, and a `type: 'number'` over `null`
 * returns `0`. None of that fails — it comes out wrong and silently.
 *
 * The generator derives the response from the **model**, and the model is not the truth about
 * what the route returns in two cases, both already seen here:
 *
 * - the use-case transforms the field along the way (`FILE_UPLOAD_ACCEPTED` is a
 *   `String` in the schema and goes out as a list, split by `;`);
 * - the relation is populated in some routes of the slice and not in others (the `user` of
 *   `error-logs` only comes populated in `paginated`).
 *
 * This command takes a real document of each model, serializes it through the schema
 * the route publishes and compares it with the input. A field that changes type or value along
 * the way is a defect.
 *
 * ```bash
 * pnpm openapi:verify
 * ```
 */

const ROOT = process.cwd()

/** A node of the document the route returns, already serialized. */
type Value = JsonObject

/**
 * What the use-case does before answering, and the raw document does not reproduce.
 *
 * A new entry here is a sign that the response diverged from the model — it is worth checking
 * whether the registry needs `fields` or a per-operation key before
 * simply registering the exception.
 */
const TRANSFORMS: Readonly<Record<string, (value: Value) => Value>> = {
  // `setting/settings/{show,update}`: the list of accepted extensions is written as
  // text and returned split.
  '/setting': (value) => {
    let accepted = ''
    if (typeof value.FILE_UPLOAD_ACCEPTED === 'string')
      accepted = value.FILE_UPLOAD_ACCEPTED
    return { ...value, FILE_UPLOAD_ACCEPTED: accepted.split(';') }
  },
}

/** Routes whose use-case populates a ref the store's `hydrate()` does not populate. */
const POPULATED_REF: Readonly<Record<string, string>> = {
  'GET /error-logs/paginated': 'user',
  'GET /workspaces/{_id}/members': 'user',
}

export class Verify {
  /** The JSON type of the value, with `array` and `null` separated from `object`. */
  static jsonTypeOf(value: unknown): string {
    if (Array.isArray(value)) return 'array'
    if (value === null) return 'null'
    return typeof value
  }

  /** The `key` property of `value`, or `undefined` when `value` is not an object. */
  static propertyOf(value: unknown, key: string): unknown {
    if (typeof value !== 'object' || value === null) return undefined
    return Reflect.get(value, key)
  }

  /**
   * A `Date` turning into text is serialization doing what it should, not a defect.
   *
   * The left side is `ModelEntity.toEntity`, which returns the `Date` intact; the right one has already
   * gone through `fast-json-stringify`, where it becomes ISO. Since
   * `typeof new Date()` is `'object'`, the raw comparison flagged `object ->
   * string` on `createdAt`, `updatedAt` and the migration stamps.
   *
   * The value is checked, and not only the type: a `Date` that came out truncated, with
   * another time zone or as `"[object Object]"` still fails, which is the class
   * of defect this file exists to catch.
   */
  static isSerializedDate(before: unknown, after: unknown): boolean {
    if (!(before instanceof Date)) return false
    if (typeof after !== 'string') return false

    return before.toISOString() === after
  }

  /** The paths where serialization changed the data. */
  static divergences(
    before: unknown,
    after: unknown,
    path = '',
    findings: string[] = [],
  ): string[] {
    if (Verify.isSerializedDate(before, after)) return findings

    if (Verify.jsonTypeOf(before) !== Verify.jsonTypeOf(after)) {
      let where = path
      if (!where) where = '(raiz)'
      findings.push(
        `${where}: ${Verify.jsonTypeOf(before)} -> ${Verify.jsonTypeOf(after)}`,
      )
      return findings
    }

    if (
      Verify.jsonTypeOf(before) === 'object' &&
      before !== null &&
      after !== null
    ) {
      const left: Value = ModelCast.documentOf(before)
      const right: Value = ModelCast.documentOf(after)

      for (const key of Object.keys(left)) {
        let child = key
        if (path) child = `${path}.${key}`

        // A key the schema does not declare and `fast-json-stringify` silently
        // drops: the client stops receiving the field, and before this went
        // green. `undefined` does not count -- JSON does not serialize it anyway.
        if (!Object.hasOwn(right, key)) {
          if (left[key] !== undefined) findings.push(`${child}: removido`)
          continue
        }

        Verify.divergences(left[key], right[key], child, findings)
      }
    }

    // Every item, and not only the first: a heterogeneous list (one item populated,
    // another only with the id) broke on the second and went green.
    if (Array.isArray(before) && Array.isArray(after)) {
      before.forEach((item, index) => {
        if (index >= after.length) return
        Verify.divergences(item, after[index], `${path}[${index}]`, findings)
      })
    }

    return findings
  }

  /** Route -> registry key, read from the calls of the generated file. */
  static async registryRoutes(): Promise<Map<string, string>> {
    const source = await readFile(
      join(ROOT, 'app/core/openapi/schema.generated.ts'),
      'utf-8',
    )

    const map = new Map<string, string>()

    for (const block of source.split(/\n {2}'(?=[A-Z]+ \/)/)) {
      const route = block.match(/^([A-Z]+ [^']+)':/)?.[1]
      const key = block.match(
        /(?:detail|collection|paginated|wrapped)\('([^']+)'\)/,
      )?.[1]
      if (route && key) map.set(route, key)
    }

    return map
  }

  /** Walks up the path until it finds the entry, like the registry's `resolve`. */
  static entryOf(key: string): unknown {
    const parts = key.split('/')

    for (let depth = parts.length; depth > 0; depth -= 1) {
      const found = RESPONSES[parts.slice(0, depth).join('/')]
      if (found) return found
    }

    return undefined
  }

  /** The body schema of the operation's first 2xx response. */
  static successBodyOf(operation: unknown): SchemaObject | null {
    const responses = Verify.propertyOf(operation, 'responses')
    if (typeof responses !== 'object' || responses === null) return null

    for (const [status, response] of Object.entries(responses)) {
      if (!status.startsWith('2')) continue
      const content = Verify.propertyOf(response, 'content')
      const json = Verify.propertyOf(content, 'application/json')
      const schema = Verify.propertyOf(json, 'schema')
      if (Verify.isSchemaObject(schema)) return schema
    }

    return null
  }

  /** A JSON object (neither list nor null): the shape of a published schema. */
  static isSchemaObject(value: unknown): value is SchemaObject {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
  }

  /** Wraps the item as the route returns it: list, page or loose resource. */
  static asRouteReturns(schema: SchemaObject, item: Value): unknown {
    if (schema.type === 'array') return [item]

    const properties = schema.properties
    if (typeof properties === 'object' && properties !== null) {
      if ('data' in properties) {
        return {
          data: [item],
          meta: { total: 1, page: 1, perPage: 10, lastPage: 1, firstPage: 1 },
        }
      }
    }

    return item
  }

  /**
   * A real document of the collection (or a synthetic one, only with the defaults), already
   * serialized as the route returns it: raw `findOne` through the definition, the store's `hydrate()`,
   * `RefLoader.loadRefs` for the ref the route populates and `ModelEntity.toEntity`. With no data in the
   * database, an in-memory document: covers scalar coercion, which is where most
   * of the risk lives.
   */
  static async readDocument(
    entry: ModelResource,
    reference: string | undefined,
    synthetic: Set<string>,
  ): Promise<Value> {
    const definition: AnyModelDefinition = entry.model
    const fields = ModelRegistry.storedFields(definition)
    const collection = new ScopedCollection(
      Database.systemDb,
      definition,
    ).unscoped()
    let doc = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      collection.findOne({}),
    )
    if (!doc) {
      synthetic.add(definition.name)
      doc = { _id: new ObjectId(), ...ModelCast.applyDefaults(fields, {}) }
    }
    // The relations the response declares preloaded: it is the contract that is
    // checked, and not what a repository loads internally.
    await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      Verify.populate([doc], entry.relations),
    )
    if (reference) {
      const ref = ModelCast.specAt(fields, reference)?.ref
      if (ref) {
        const other = new ScopedCollection(
          Database.systemDb,
          ModelRegistry.modelDefinition(ref),
        )
        await RefLoader.loadRefs([doc], reference, other.unscoped(), {
          name: 1,
          email: 1,
          _id: 1,
        })
      }
    }
    return ModelEntity.toEntity<Value>(fields, doc, {
      derive: definition.derive,
    })
  }

  /**
   * Loads into the documents the declared relations, and those inside them
   * (`group.permissions`), in order: the nested path after the parent.
   */
  static async populate(
    docs: Document[],
    relations: RelationMap | undefined,
    prefix = '',
  ): Promise<void> {
    for (const [name, relation] of Object.entries(relations ?? {})) {
      let resource = relation
      if (Array.isArray(relation)) resource = relation[0]
      if (Array.isArray(resource)) continue
      let path = name
      if (prefix) path = `${prefix}.${name}`
      const other = new ScopedCollection(
        Database.systemDb,
        resource.model,
      ).unscoped()
      await RefLoader.loadRefs(docs, path, other)
      await Verify.populate(docs, resource.relations, path)
    }
  }

  static async main(): Promise<void> {
    await Database.openStandaloneClientFromEnv()

    const api: unknown = JSON.parse(
      await readFile(join(ROOT, 'openapi.json'), 'utf-8'),
    )
    const paths = Verify.propertyOf(api, 'paths')
    const routes = await Verify.registryRoutes()

    const cache = new Map<string, Value>()
    const synthetic = new Set<string>()
    const problems: string[] = []
    let checked = 0

    for (const [route, key] of [...routes].sort()) {
      const entry = Verify.entryOf(key)
      if (!entry || !OpenApiDocs.isModelResource(entry)) continue

      const method = route.slice(0, route.indexOf(' ')).toLowerCase()
      const path = route.slice(route.indexOf(' ') + 1)
      const schema = Verify.successBodyOf(
        Verify.propertyOf(Verify.propertyOf(paths, path), method),
      )
      if (!schema) continue

      const reference = POPULATED_REF[route]
      // By the entry, and not by the model: `USER_DETAIL` and `USER_LIST` populate
      // different relations of the same document.
      const documentKey = `${key}:${reference ?? ''}`

      let value = cache.get(documentKey)
      if (value === undefined) {
        value = await Verify.readDocument(entry, reference, synthetic)
        cache.set(documentKey, value)
      }
      const transform = TRANSFORMS[path]
      if (transform) value = transform(value)

      const item = Verify.asRouteReturns(schema, value)
      checked += 1

      try {
        // `fast-json-stringify` types the serializer as `any`; it returns
        // the JSON text.
        const serialized: unknown = build(schema)(item)
        const findings = Verify.divergences(
          item,
          JSON.parse(String(serialized)),
        )
        if (findings.length === 0) continue
        problems.push(`  ${route}\n    ${findings.slice(0, 5).join('\n    ')}`)
      } catch (error) {
        let message = String(error)
        if (error instanceof Error) message = error.message
        problems.push(`  ${route}\n    recusado: ${message}`)
      }
    }

    writeOut(`${checked} rotas do registro conferidas com dado real.`)

    if (synthetic.size > 0) {
      writeOut(
        `Sem dado no banco, conferidos com documento em memoria: ${[...synthetic].sort().join(', ')}.`,
      )
    }

    if (problems.length === 0) {
      writeOut('Nenhuma resposta e alterada pela serializacao.')
      return
    }

    writeErr(
      `\n${problems.length} resposta(s) alterada(s) pela serializacao:\n`,
    )
    writeErr(problems.join('\n'))
    writeErr(
      '\nO schema declara uma forma que a rota nao devolve. Corrija o registro ' +
        'em `app/core/openapi/response.ts` — com `fields` para campo transformado, ou ' +
        'com uma chave por operacao para relacao populada so em algumas.',
    )
    process.exit(1)
  }
}

// Only as the entry point: the unit spec imports the class without running it.
if (import.meta.main) {
  await Verify.main()
  await Database.closeStandaloneClient()
  process.exit(0)
}
