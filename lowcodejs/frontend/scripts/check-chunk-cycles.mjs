#!/usr/bin/env node
/**
 * Is there a static import cycle between the chunks of the build?
 *
 * A cycle between chunks passes the build and breaks SSR at runtime: one chunk
 * evaluates while the other is still half initialized, and the first access to
 * an export of the unfinished chunk fails. The usual cause is importing a
 * route's `Route` outside the route file (`_standards/frontend.md` §9.10).
 *
 * Reads `.output/` as text after `pnpm build` and follows only static imports
 * (`import ... from`, `import "..."`, `export ... from`) with a relative
 * specifier. A dynamic `import()` is lazy and does not join the cycle.
 *
 *     pnpm build && pnpm chunks:check        (from frontend/)
 *
 * Exits 1 listing each cycle.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Finds the static import graph of a build directory and its cycles. */
export class ChunkCycleChecker {
  static CHUNK_EXTENSIONS = ['.js', '.mjs']

  /**
   * Relative specifiers of the static imports and re-exports of one chunk.
   * The clause between the keyword and `from` never holds `(`, so a dynamic
   * `import("./x")` does not match.
   */
  static staticImports(source) {
    const pattern =
      /(?:^|[;\s})])(?:import|export)\s*(?:[\w$*{}\s,]*?\s*from\s*)?["'](\.{1,2}\/[^"']+)["']/g
    return [...source.matchAll(pattern)].map((match) => match[1] ?? '')
  }

  /** Every chunk under `dir`, recursively. */
  static chunkFiles(dir) {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      if (statSync(path).isDirectory())
        return ChunkCycleChecker.chunkFiles(path)
      if (ChunkCycleChecker.CHUNK_EXTENSIONS.some((ext) => name.endsWith(ext)))
        return [path]
      return []
    })
  }

  /** Static import graph: chunk path to the chunk paths it imports. */
  static graph(dir) {
    const files = ChunkCycleChecker.chunkFiles(resolve(dir))
    const known = new Set(files)
    return new Map(
      files.map((file) => [
        file,
        ChunkCycleChecker.staticImports(readFileSync(file, 'utf8'))
          .map((specifier) => resolve(dirname(file), specifier))
          .filter((target) => known.has(target)),
      ]),
    )
  }

  /**
   * Strongly connected components with more than one chunk, or a chunk that
   * imports itself (Tarjan). Each one is a cycle to break.
   */
  static cycles(graph) {
    const index = new Map()
    const low = new Map()
    const onStack = new Set()
    const stack = []
    const found = []
    let next = 0

    const visit = (node) => {
      index.set(node, next)
      low.set(node, next)
      next += 1
      stack.push(node)
      onStack.add(node)
      for (const target of graph.get(node) ?? []) {
        if (!index.has(target)) {
          visit(target)
          low.set(node, Math.min(low.get(node), low.get(target)))
        } else if (onStack.has(target)) {
          low.set(node, Math.min(low.get(node), index.get(target)))
        }
      }
      if (low.get(node) !== index.get(node)) return
      const component = []
      let member = ''
      do {
        member = stack.pop() ?? node
        onStack.delete(member)
        component.push(member)
      } while (member !== node)
      const selfImport = (graph.get(node) ?? []).includes(node)
      if (component.length > 1 || selfImport) found.push(component.sort())
    }

    for (const node of graph.keys()) if (!index.has(node)) visit(node)
    return found
  }

  /** Runs over `.output/` and returns the process exit code. */
  static run(outputDir) {
    if (!existsSync(outputDir)) {
      process.stderr.write(
        `check-chunk-cycles: ${outputDir} not found; run pnpm build first.\n`,
      )
      return 1
    }
    const cycles = ChunkCycleChecker.cycles(ChunkCycleChecker.graph(outputDir))
    if (cycles.length === 0) {
      process.stdout.write(
        'check-chunk-cycles: no static import cycle between chunks.\n',
      )
      return 0
    }
    process.stderr.write(
      `check-chunk-cycles: ${cycles.length} cycle(s) between chunks:\n`,
    )
    for (const cycle of cycles) {
      process.stderr.write(
        `  - ${cycle.map((file) => relative(outputDir, file)).join(' <-> ')}\n`,
      )
    }
    return 1
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const outputDir = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../.output',
  )
  process.exitCode = ChunkCycleChecker.run(outputDir)
}
