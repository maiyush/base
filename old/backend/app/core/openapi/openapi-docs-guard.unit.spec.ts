import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * The `docs` prose is published in the OpenAPI, and it said "MASTER only"
 * on routes whose middleware asks for an area capability or a table
 * permission. The chain each route really runs is `authz-baseline.json`
 * (`authz:check`); a guard named in the prose must be in that chain.
 */
const OPENAPI = join(process.cwd(), 'openapi.json')
const BASELINE = join(process.cwd(), 'app/core/openapi/authz-baseline.json')

// A restriction stated in the prose, not a mere mention of the role.
const ROLE_CLAIM =
  /(?:Restrito|Só|Somente|Apenas)[^.]*\bMASTER\b|MASTER\/ADMINISTRATOR/
const GUARD_CLAIM = /Exige (?:a capacidade )?([A-Z][A-Z_]{3,})/g

describe('openapi docs × middleware chain', () => {
  const openapi: unknown = JSON.parse(readFileSync(OPENAPI, 'utf-8'))
  const baseline: unknown = JSON.parse(readFileSync(BASELINE, 'utf-8'))

  function chainOf(key: string): Array<string> {
    const chain = field(baseline, key)
    if (!Array.isArray(chain)) return []
    return chain.filter((item): item is string => typeof item === 'string')
  }

  function field(node: unknown, key: string): unknown {
    if (typeof node !== 'object' || node === null) return null
    return Reflect.get(node, key)
  }

  function operations(): Array<{ key: string; text: string }> {
    const paths = field(openapi, 'paths')
    if (typeof paths !== 'object' || paths === null) return []
    return Object.entries(paths).flatMap(([path, methods]) => {
      if (typeof methods !== 'object' || methods === null) return []
      return Object.entries(methods).map(([method, operation]) => {
        let text = ''
        const description = field(operation, 'description')
        if (typeof description === 'string') text = description
        return { key: `${method.toUpperCase()} ${path}`, text }
      })
    })
  }

  it('a MASTER claim has a Role guard behind it', () => {
    const wrong = operations()
      .filter(({ text }) => ROLE_CLAIM.test(text))
      .filter(({ key }) => !chainOf(key).some((g) => g.startsWith('Role(')))
      .map(({ key }) => key)
    expect(wrong).toEqual([])
  })

  it('a required capability or table permission is in the chain', () => {
    const wrong = operations().flatMap(({ key, text }) =>
      [...text.matchAll(GUARD_CLAIM)]
        .map((match) => match[1])
        .filter((guard) => !chainOf(key).some((g) => g.includes(`(${guard}`)))
        .map((guard) => `${key}: ${guard}`),
    )
    expect(wrong).toEqual([])
  })
})
