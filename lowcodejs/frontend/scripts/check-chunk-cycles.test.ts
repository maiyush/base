import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { ChunkCycleChecker } from './check-chunk-cycles.mjs'

describe('ChunkCycleChecker', () => {
  let dir = ''

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'chunk-cycles-'))
    mkdirSync(join(dir, 'assets'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  const chunk = (name: string, source: string): string => {
    const path = join(dir, name)
    writeFileSync(path, source)
    return path
  }

  it('reads minified and formatted static imports and re-exports', () => {
    const source = [
      'import"./runtime-a.js";import{i as e,t}from"./link-b.js";',
      'import { createServerFn } from "./_ssr/ssr.mjs";',
      'export * from "../shared-c.mjs";',
      'export{x as y}from"./d.js";',
    ].join('\n')

    expect(ChunkCycleChecker.staticImports(source)).toEqual([
      './runtime-a.js',
      './link-b.js',
      './_ssr/ssr.mjs',
      '../shared-c.mjs',
      './d.js',
    ])
  })

  it('ignores dynamic imports and bare package specifiers', () => {
    const source =
      'const m=()=>import("./lazy.js");import{a}from"react";import "node:fs";'

    expect(ChunkCycleChecker.staticImports(source)).toEqual([])
  })

  it('finds no cycle in an acyclic build', () => {
    chunk('assets/a.js', 'import{b}from"./b.js";')
    chunk('assets/b.js', 'import"./c.js";')
    chunk('assets/c.js', 'export const c=1;')

    expect(ChunkCycleChecker.run(dir)).toBe(0)
  })

  it('reports a cycle between chunks, also across folders', () => {
    const a = chunk('assets/a.js', 'import{b}from"../b.mjs";')
    const b = chunk('b.mjs', 'import { a } from "./assets/a.js";')
    chunk('c.mjs', 'import "./b.mjs";')

    expect(ChunkCycleChecker.cycles(ChunkCycleChecker.graph(dir))).toEqual([
      [a, b].sort(),
    ])
    expect(ChunkCycleChecker.run(dir)).toBe(1)
  })

  it('does not count a dynamic import back as a cycle', () => {
    chunk('a.js', 'import{b}from"./b.js";')
    chunk('b.js', 'const a=()=>import("./a.js");')

    expect(ChunkCycleChecker.run(dir)).toBe(0)
  })

  it('fails when the build output is missing', () => {
    expect(ChunkCycleChecker.run(join(dir, 'missing'))).toBe(1)
  })
})
