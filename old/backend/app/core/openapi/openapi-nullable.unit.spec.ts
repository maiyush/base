import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const OPENAPI = join(process.cwd(), 'openapi.json')

/**
 * `{ nullable: true }` without `type` is a schema ajv rejects when compiling. The
 * `fast-json-stringify` only hands the schema to ajv when there is an `anyOf`, so the
 * defect sleeps until a union shows up in the same response -- and then the whole
 * route becomes 500. That is what took down `POST /tools/export-table` and the
 * cross-installation import plans CRUD.
 *
 * `openapi:check` ensures `openapi.json` reflects
 * `schema.generated.ts`, so checking the JSON covers the routes.
 */
function typelessNullables(node: unknown, path: string): Array<string> {
  if (Array.isArray(node)) {
    return node.flatMap((item, index) =>
      typelessNullables(item, `${path}[${index}]`),
    )
  }
  if (!node || typeof node !== 'object') return []

  const found: Array<string> = []
  if ('nullable' in node && node.nullable === true && !('type' in node)) {
    found.push(path)
  }
  for (const [key, value] of Object.entries(node)) {
    found.push(...typelessNullables(value, `${path}.${key}`))
  }
  return found
}

describe('openapi.json response schemas', () => {
  it('no `nullable` without `type`', () => {
    const document: unknown = JSON.parse(readFileSync(OPENAPI, 'utf8'))

    expect(typelessNullables(document, '')).toEqual([])
  })
})
