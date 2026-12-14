import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const OPENAPI = join(process.cwd(), 'openapi.json')

/**
 * A 2xx without a body is a 204 (`_standards/backend.md` §4.5). A 200/201 with
 * no `content`, or with the JSON `null` (`enum: [null]`) standing in for "no
 * body", is the old contract coming back.
 */
function entries(node: unknown): Array<[string, unknown]> {
  if (typeof node !== 'object' || node === null) return []
  return Object.entries(node)
}

function isBodiless(response: unknown): boolean {
  const content = entries(response).find(([key]) => key === 'content')?.[1]
  if (content === undefined) return true
  return entries(content).some(([, media]) => {
    const schema = entries(media).find(([key]) => key === 'schema')?.[1]
    const only = entries(schema).find(([key]) => key === 'enum')?.[1]
    return JSON.stringify(only) === '[null]'
  })
}

describe('2xx responses of openapi.json', () => {
  it('every 2xx without a body is a 204', () => {
    const document: unknown = JSON.parse(readFileSync(OPENAPI, 'utf8'))
    const paths = entries(document).find(([key]) => key === 'paths')?.[1]

    const bodilessNot204 = entries(paths).flatMap(([path, methods]) =>
      entries(methods).flatMap(([method, operation]) => {
        const responses = entries(operation).find(
          ([key]) => key === 'responses',
        )?.[1]
        return entries(responses)
          .filter(([status]) => status.startsWith('2') && status !== '204')
          .filter(([, response]) => isBodiless(response))
          .map(([status]) => `${method.toUpperCase()} ${path} ${status}`)
      }),
    )

    expect(bodilessNot204).toEqual([])
  })
})
