import { describe, expect, it } from 'vitest'

import * as shared from '@lowcodejs/shared'
import { z } from '@lowcodejs/shared'

import { SCREEN_FIELD_LABELS } from './validator-messages'
import { formModules, formValidators } from './validator-test-helpers'

/**
 * The four validator invariants, all read from the validators themselves.
 *
 * None of them keeps a second list: the source is the `toJSONSchema()` of each
 * compiled validator, so a new field without a cap or label is born red
 * on its own. That is why the scan is by **module**, and not by the routes'
 * `SCHEMAS`: a validator not wired to a route yet, and a validator that validates
 * something that is not a request body (the extension manifest, the schema
 * import YAML), vanish from the route artifact and still count here.
 */

/** `maxLength` is a direct cap; the other three limit by another path. */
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

/** Typed shallow copy of a JSON Schema node, as `backend/app/core/schema.ts` does. */
function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null

  const record: Record<string, unknown> = {}
  Object.assign(record, value)
  return record
}

/** The value of `key` on the node, always as a list: one child or several. */
function branch(node: unknown, key: string): Array<unknown> {
  const record = asRecord(node)
  if (!record || !(key in record)) return []

  const value = record[key]
  if (Array.isArray(value)) return value

  return [value]
}

/**
 * Every schema node, with the path to it.
 *
 * The node enters on the visit, not on the descent: an array of text item
 * (`z.array(z.string())`) lives directly in `items`, and not under
 * `properties`; looking only there would let it slip.
 */
function nodes(node: unknown, path = ''): Array<[string, unknown]> {
  const found: Array<[string, unknown]> = []

  if (path) found.push([path, node])

  // `anyOf`/`oneOf` do not advance the path: it is the same field, in another shape.
  for (const key of ['anyOf', 'oneOf']) {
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

  // The value of a `z.record()`. The key is free, so the path gets `.*`;
  // and without descending here an uncapped `z.record(z.string(), z.string())` would go
  // unnoticed, which is the only schema spot the traversal did not see yet.
  for (const additional of branch(node, 'additionalProperties')) {
    if (typeof additional === 'boolean') continue
    found.push(...nodes(additional, `${path}.*`))
  }

  return found
}

/**
 * The form schemas: the screen extension of a shared validator, next to the
 * form that uses it (`validator-test-helpers.ts`).
 */
const ownValidators = Object.values(formValidators)

// Plus the `@lowcodejs/shared` ones: the schema the screen and the API share is also
// a screen validator, and its cap is checked here. The label, not: the shared
// validator compiles with the shared provider, and it is against the map there that
// its label is checked (below).
// The response contract (`shared/src/responses/`) also exports Zod schemas, but
// it describes what the API returns, not what a screen sends: it stays out.
const RESPONSE_SCHEMA = /Response$|Envelope$|^PaginationMeta$/
const sharedValidators = Object.entries<unknown>(shared)
  .filter(([name]) => !RESPONSE_SCHEMA.test(name))
  .map(([, value]) => value)
  .filter(isValidator)

const validators = [...ownValidators, ...sharedValidators]

const found = validators.flatMap((each) => nodes(schemaOf(each)))

/**
 * The path of each field. Neither the array `[]` nor the free-key `.*` of
 * `record` are field names, so they are removed, and with them goes the path that was
 * **only** `[]`, from a validator whose root is an array: with no name left,
 * there is no label to require.
 */
// An action that reads more than one source validates all of them in a single validator, one key
// per source (`params`, `body`, `query`): the label belongs to the field, not the source,
// as in the shared `ArrayAwareMessagesProvider`.
const SOURCE = /^(params|query|body)(\.|$)/

function fieldsOf(each: ReadonlyArray<z.ZodType>): ReadonlySet<string> {
  return new Set(
    each
      .flatMap((validator) => nodes(schemaOf(validator)))
      .map(([path]) =>
        path.replaceAll('[]', '').replaceAll('.*', '').replace(SOURCE, ''),
      )
      .filter(Boolean),
  )
}

const ownFields = fieldsOf(ownValidators)
const sharedFields = fieldsOf(sharedValidators)
const fields = new Set([...ownFields, ...sharedFields])

const sharedLabels: Record<string, string> = {
  ...shared.FIELD_LABELS,
  ...shared.FORM_FIELD_LABELS,
}
// The screen reads the shared labels with its own on top (`validator-messages.ts`).
const labels: Record<string, unknown> = {
  ...sharedLabels,
  ...SCREEN_FIELD_LABELS,
}

function leafOf(path: string): string {
  return path.slice(path.lastIndexOf('.') + 1)
}

/** The paths without a label in the given map, by the whole path or by the leaf. */
function withoutLabel(
  paths: ReadonlySet<string>,
  map: Record<string, unknown>,
): Array<string> {
  return [...paths]
    .filter((path) => !(path in map) && !(leafOf(path) in map))
    .sort()
}
const messages: Record<string, string> = {
  ...shared.RULE_MESSAGES,
  ...shared.FORM_RULE_MESSAGES,
}

describe('validator > a varredura', () => {
  it('finds the validators', () => {
    // A guard against this suite's worst failure mode: if the form modules
    // stop exporting validators, the list comes empty and the four assertions
    // below pass without having looked at anything. Green by omission is worse than red.
    expect(validators.length).toBeGreaterThan(30)
  })

  it('every listed form module exports at least one validator', () => {
    // A listed module without a validator is leftover from a change: the list
    // in `validator-test-helpers.ts` points at a form that no longer has one.
    const vazios = Object.entries(formModules)
      .filter(([, modulo]) => !Object.values(modulo).some(isValidator))
      .map(([caminho]) => caminho)

    expect(vazios).toEqual([])
  })
})

describe('validator > text caps', () => {
  it('every text field has a length limit', () => {
    // Without a cap, a large value goes through validation and only blows up in Mongo: what
    // should be a 400 pointing at the field becomes a 500 with "erro interno" on screen,
    // and the server log is the only place where what happened shows up.
    const withoutCap = found
      .filter(([, node]) => branch(node, 'type').includes('string'))
      .filter(([, node]) => {
        const keywords = asRecord(node)
        if (!keywords) return false

        return !CEILINGS.some((keyword) => keyword in keywords)
      })
      .map(([path]) => path)

    expect([...new Set(withoutCap)].sort()).toEqual([])
  })
})

describe('validator > labels', () => {
  it('every field has a Portuguese name', () => {
    // A field without a label breaks nothing; it only makes the screen ask "Informe
    // SYSTEM_NAME" instead of "Informe o nome do sistema". The raw name serves as the
    // Zod fallback, so it is enough for the leaf to have a label: `relationship.max`
    // falls back to `max` when the whole path is not listed.
    //
    // A `field.rule` message does **not** waive the label, even if it resolves
    // that rule's text: it covers one rule, and the `{{ field }}` of the others
    // still falls back to the raw name. That is how `permissions` slipped through:
    // it had `permissions.array.minLength` and nothing else.
    expect(withoutLabel(ownFields, labels)).toEqual([])
  })

  it('every shared validator field has a name in the shared map', () => {
    expect(withoutLabel(sharedFields, sharedLabels)).toEqual([])
  })

  it('no label is left for a field that no longer exists', () => {
    // The reverse of the test above: `passwordConfirmation` stayed in the map after
    // the field became `confirmPassword`, and a dead label does not warn that it died.
    const leaves = new Set([...fields].map(leafOf))

    const orfaos = Object.keys(SCREEN_FIELD_LABELS)
      .filter((key) => !fields.has(key) && !leaves.has(key))
      .sort()

    expect(orfaos).toEqual([])
  })
})

describe('validator > messages', () => {
  it('no message slipped through in English', () => {
    // `{{ field }}` is a Zod placeholder, not displayed text: it is removed before the
    // search, otherwise every message that names the field would be flagged as English.
    const suspeitas = Object.entries(messages)
      .filter(([, message]) =>
        /\b(the|must|field|should|at least|at most)\b/i.test(
          message.replaceAll(/\{\{.*?\}\}/g, ''),
        ),
      )
      .map(([rule]) => rule)

    expect(suspeitas).toEqual([])
  })
})
