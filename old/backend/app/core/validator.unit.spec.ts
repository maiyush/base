/// <reference types="vite/client" />
import * as shared from '@lowcodejs/shared'
import { FIELD_LABELS, RULE_MESSAGES } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { BULK_IDS_MAX, ValidatorRules, z } from '#core/validator'

/**
 * The four invariants of the validators, all read from the validators themselves.
 *
 * None of them keeps a second list: the source is the `toJSONSchema()` of each
 * compiled validator, so a new field without a ceiling or a label is born red
 * on its own. That is why the scan is by **module**, and not by the routes'
 * `SCHEMAS`: a validator not yet wired to a route, and a validator that validates
 * something that is not a request body -- the extension manifest, the schema
 * import YAML --, disappear from the route artifact and still count here.
 */

/** `maxLength` is a direct ceiling; the other three limit by another path. */
const CEILINGS = ['maxLength', 'format', 'pattern', 'enum', 'const']

function isValidator(value: unknown): value is z.ZodType {
  return value instanceof z.ZodType
}

/**
 * The JSON Schema of the input side of a validator (`z.toJSONSchema`,
 * _doc-lib/zod.md#json-schema). What has no JSON Schema (a `custom` predicate, a
 * `transform`) comes out as `{}`: the deliberate absence of a shape, which has
 * neither a ceiling nor a label to require.
 */
function schemaOf(validator: z.ZodType): unknown {
  return z.toJSONSchema(validator, { io: 'input', unrepresentable: 'any' })
}

/** Typed shallow copy of a JSON Schema node, as `schema.ts` does. */
function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null

  const record: Record<string, unknown> = {}
  Object.assign(record, value)
  return record
}

/** The value of `key` in the node, always as a list: one child or several. */
function branch(node: unknown, key: string): unknown[] {
  const record = asRecord(node)
  if (!record || !(key in record)) return []

  const value = record[key]
  if (Array.isArray(value)) return value

  return [value]
}

/**
 * Every node of the schema, with the path to it.
 *
 * The node enters the visit, and not the descent: an item of a text array
 * (`z.array(z.string())`) lives directly in `items`, and not under
 * `properties` -- looking only there would let it pass.
 */
function nodes(node: unknown, path = ''): Array<[string, unknown]> {
  const found: Array<[string, unknown]> = []

  if (path) found.push([path, node])

  // `anyOf`/`oneOf` do not advance the path: it is the same field, in another shape.
  for (const key of ['anyOf', 'oneOf', 'allOf']) {
    for (const each of branch(node, key)) found.push(...nodes(each, path))
  }
  for (const each of branch(node, 'items')) {
    found.push(...nodes(each, `${path}[]`))
  }

  for (const properties of branch(node, 'properties')) {
    const record = asRecord(properties)
    if (!record) continue

    for (const [name, child] of Object.entries(record)) {
      found.push(...nodes(child, [path, name].filter(Boolean).join('.')))
    }
  }

  // The value of a `z.record()`. The key is free, so the path gets `.*`
  // -- and without descending here a `z.record(z.string(), z.string())` without a ceiling would
  // slip through, which is the only point of the schema the traversal did not see yet.
  for (const additional of branch(node, 'additionalProperties')) {
    if (typeof additional === 'boolean') continue
    found.push(...nodes(additional, `${path}.*`))
  }

  return found
}

// Plus `@lowcodejs/shared`: the validator the API and the screen share is an API
// validator, and its ceiling and labels are required here.
const modules = {
  shared,
  ...import.meta.glob('../**/*.validator.ts', { eager: true }),
  ...import.meta.glob('../services/extension/extension.contract.ts', {
    eager: true,
  }),
}

// Only the request side: `shared` also exports the response schemas
// (`responses/`, `architecture.md` §10), which are what the API sends, not what a
// user types, so neither the ceiling nor the label applies to them.
const validators = Object.values(modules).flatMap((module) =>
  Object.entries(asRecord(module) ?? {})
    .filter(([name]) => !/(Response|Envelope|PaginationMeta)$/.test(name))
    .map(([, value]) => value)
    .filter(isValidator),
)

const found = validators.flatMap((each) => nodes(schemaOf(each)))

/**
 * The path of each field. Neither the array `[]` nor the free-key `.*` of
 * `record` is a field name, so they come out -- and with them goes the path that was
 * **only** `[]`, of the validator whose root is an array: with no name left,
 * there is no label to require.
 */
const fields = new Set(
  found
    .map(([path]) =>
      path
        .replaceAll('[]', '')
        .replaceAll('.*', '')
        // A acao que le mais de uma origem tem uma chave por origem; o campo
        // e o que vem depois dela (o provider de mensagens faz o mesmo corte).
        .replace(/^(params|query|body)(\.|$)/, ''),
    )
    .filter(Boolean),
)

const labels: Record<string, string> = FIELD_LABELS
const messages: Record<string, string> = RULE_MESSAGES

function leafOf(path: string): string {
  return path.slice(path.lastIndexOf('.') + 1)
}

describe('validator > a varredura', () => {
  it('finds the validators', () => {
    // Guard against the worst failure mode of this suite: if the
    // `import.meta.glob` pattern stops matching -- renamed folder, moved file --
    // the list comes empty and the four assertions below pass without having looked at
    // anything. Green by omission is worse than red.
    expect(validators.length).toBeGreaterThan(100)
  })
})

describe('validator > text caps', () => {
  it('every text field has a length limit', () => {
    // Without a ceiling, a large value crosses validation and only blows up at Mongo: what
    // should be a 400 pointing at the field becomes a 500 with "erro interno" on the screen,
    // and the server log is the only place where what happened shows up.
    const uncapped = found
      .filter(([, node]) => branch(node, 'type').includes('string'))
      .filter(([, node]) => {
        const keywords = asRecord(node)
        if (!keywords) return false

        return !CEILINGS.some((keyword) => keyword in keywords)
      })
      .map(([path]) => path)

    expect([...new Set(uncapped)].sort()).toEqual([])
  })
})

describe('validator > rotulos', () => {
  it('every field has a Portuguese name', () => {
    // A field without a label breaks nothing -- it just makes the screen ask "Informe
    // SYSTEM_NAME" instead of "Informe o nome do sistema". The raw name serves as the
    // fallback, so it is enough for the leaf to have a label: `relationship.max`
    // falls back to `max` when the whole path is not listed.
    //
    // A `field.rule` message does **not** waive the label, even if it resolves
    // the text of that rule: it covers one rule, and the `{{ field }}` of the others
    // keeps falling back to the raw name. That is how `permissions` passed --
    // it had `permissions.array.minLength` and nothing else.
    const unlabeled = [...fields]
      .filter((path) => {
        if (path in labels) return false

        return !(leafOf(path) in labels)
      })
      .sort()

    expect(unlabeled).toEqual([])
  })

  it('no label is left for a field that no longer exists', () => {
    // The opposite of the test above: `passwordConfirmation` stayed in the map after
    // the field became `confirmPassword`, and a dead label does not warn that it died.
    const leaves = new Set([...fields].map(leafOf))

    const orphans = Object.keys(labels)
      .filter((key) => !fields.has(key) && !leaves.has(key))
      .sort()

    expect(orphans).toEqual([])
  })
})

describe('validator > mensagens', () => {
  it('no message slipped through in English', () => {
    // `{{ field }}` is a placeholder, not displayed text: it comes out before the
    // search, otherwise every message that names the field would be flagged as English.
    const suspects = Object.entries(messages)
      .filter(([, message]) =>
        /\b(the|must|field|should|at least|at most)\b/i.test(
          message.replaceAll(/\{\{.*?\}\}/g, ''),
        ),
      )
      .map(([rule]) => rule)

    expect(suspects).toEqual([])
  })
})

describe('validator > sortFields', () => {
  it('turns the closed tuple into order-<column> keys and only accepts asc or desc', () => {
    const validator = z.object(
      ValidatorRules.sortFields(['name', 'created-at'] as const),
    )

    expect(
      validator.parse({ 'order-name': 'asc', 'order-created-at': 'desc' }),
    ).toEqual({ 'order-name': 'asc', 'order-created-at': 'desc' })
    expect(validator.safeParse({ 'order-name': 'up' }).success).toBe(false)
  })
})

describe('validator > bulkIds', () => {
  // F1-14: without a ceiling, each id in the list becomes a query and the size is the client's.
  const ids = (count: number): string[] =>
    Array.from({ length: count }, (_, index) =>
      index.toString(16).padStart(24, '0'),
    )

  it('accepts up to the default cap and refuses above it', () => {
    const validator = z.object({ ids: ValidatorRules.bulkIds() })

    expect(validator.safeParse({ ids: ids(BULK_IDS_MAX) }).success).toBe(true)
    expect(validator.safeParse({ ids: ids(BULK_IDS_MAX + 1) }).success).toBe(
      false,
    )
  })

  it('accepts a narrower ceiling from the caller', () => {
    const validator = z.object({ ids: ValidatorRules.bulkIds(2) })

    expect(validator.safeParse({ ids: ids(3) }).success).toBe(false)
  })
})

describe('validator > query', () => {
  it('reads the query strings: numbers, booleans and the default page', () => {
    const query = z.object({
      ...ValidatorRules.paginationFields(),
      flag: ValidatorRules.boolFlag(),
    })

    expect(query.parse({ page: '2', perPage: '10', flag: 'on' })).toEqual({
      page: 2,
      perPage: 10,
      flag: true,
    })
    expect(query.parse({})).toEqual({ page: 1, perPage: 50 })
    expect(query.safeParse({ flag: 'maybe' }).success).toBe(false)
    expect(query.safeParse({ page: '0' }).success).toBe(false)
  })
})
