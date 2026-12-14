import { describe, expect, it } from 'vitest'

import { Json } from './common.js'

/**
 * `Json.from` is the entry door of untyped JSON (`loose` body,
 * `JSON.parse`, YAML). A `__proto__` key coming from the client swapped the
 * output object's prototype, and the "inherited" property showed up as if it were data.
 */
describe('Json.from: prototype keys', () => {
  it("the JSON __proto__ does not become the output object's prototype", () => {
    const parsed: unknown = JSON.parse('{"a":1,"__proto__":{"isAdmin":true}}')
    const out = Json.objectFrom(parsed) ?? {}
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype)
    expect(Reflect.get(out, 'isAdmin')).toBeUndefined()
    expect(Object.keys(out)).toEqual(['a'])
  })

  it('constructor and prototype are dropped, including nested ones', () => {
    const parsed: unknown = JSON.parse(
      '{"x":{"constructor":{"prototype":{"p":1}},"prototype":2,"ok":3}}',
    )
    expect(Json.from(parsed)).toEqual({ x: { ok: 3 } })
  })

  it('does not pollute Object.prototype', () => {
    Json.from(JSON.parse('{"__proto__":{"polluted":true}}'))
    expect(Reflect.get({}, 'polluted')).toBeUndefined()
  })

  it('a circular reference becomes null instead of blowing the stack', () => {
    const body: Record<string, unknown> = { name: 'arquivo' }
    body.self = body
    body.list = [body]
    expect(Json.from(body)).toEqual({
      name: 'arquivo',
      self: null,
      list: [null],
    })
  })

  it('the same object in two sibling branches is not a cycle', () => {
    const shared = { a: 1 }
    expect(Json.from({ x: shared, y: shared })).toEqual({
      x: { a: 1 },
      y: { a: 1 },
    })
  })
})

describe('Json.exceedsNodes: expanded node count', () => {
  it('counts each use of a shared node and stops at the limit', () => {
    const shared = { a: 1, b: 2 }
    const doc = { x: shared, y: shared }
    expect(Json.exceedsNodes(doc, 7)).toBe(false)
    expect(Json.exceedsNodes(doc, 6)).toBe(true)
    expect(Json.exceedsNodes('solo', 1)).toBe(false)
  })
})
