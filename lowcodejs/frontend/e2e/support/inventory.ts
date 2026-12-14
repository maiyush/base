import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const FRONT = join(import.meta.dirname, '..', '..')
const ROUTES = join(FRONT, 'src', 'routes')

export type Item = {
  kind: string
  name: string
  pattern: RegExp
  file: string
  dynamic: boolean
}

function walk(dir: string, out: Array<string> = []): Array<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules') continue
    const full = join(dir, e.name)
    if (e.isDirectory()) walk(full, out)
    else if (/\.tsx?$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name))
      out.push(full)
  }
  return out
}

const escape = (t: string): string => t.replace(/[.*+?^$()|[\]\\]/g, '\\$&')

/** JSX text as a pattern: `{expr}` becomes a wildcard, inner tags disappear. */
function jsxTextToPattern(inner: string): {
  name: string
  pattern: RegExp
  dynamic: boolean
} {
  const parts = inner.replace(/<[^>]+>/g, ' ').split(/\{[^}]*\}/)
  const name = inner
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const literal = parts
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  const dynamic = literal.length === 0
  const pattern = new RegExp(
    '^\\s*' +
      parts.map((p) => escape(p.replace(/\s+/g, ' ').trim())).join('.*') +
      '\\s*$',
    'i',
  )
  return { name, pattern, dynamic }
}

// Routes: same convention as the router (folder with `_` is a layout without a segment,
// `index` is the folder, `$param` is a segment, `$` alone is the rest of the path).
function routes(): Array<Item> {
  const items: Array<Item> = []
  for (const file of walk(ROUTES)) {
    const name = file.split(sep).pop() ?? ''
    if (
      /\.lazy\.tsx?$|^-|^layout\.tsx?$|^__root/.test(name) ||
      file.includes(`${sep}-`)
    )
      continue
    const parts = relative(ROUTES, file).split(sep)
    const leaf = (parts.pop() ?? '').replace(/\.tsx?$/, '')
    const segs = parts.filter((p) => !p.startsWith('_'))
    if (leaf !== 'index') segs.push(leaf)
    const path = '/' + segs.join('/').replace(/\[\.\]/g, '.')
    const regex =
      '^' +
      path
        .split('/')
        .map((s) => {
          if (s === '$') return '.*'
          if (s.startsWith('$')) return '[^/]+'
          return escape(s)
        })
        .join('/') +
      '/?$'
    items.push({
      kind: 'rota',
      name: path,
      pattern: new RegExp(regex),
      file: relative(FRONT, file),
      dynamic: false,
    })
  }
  return items
}

const TAGS: Record<string, string> = {
  DialogTitle: 'dialog',
  SheetTitle: 'sheet',
  ConfirmDialogTitle: 'alert-dialog',
  AlertDialogTitle: 'alert-dialog',
  FieldLabel: 'campo',
  Label: 'campo',
}

function fromSource(): Array<Item> {
  const items: Array<Item> = []
  const files = walk(join(FRONT, 'src')).filter(
    (f) => !f.includes(`${sep}components${sep}ui${sep}`),
  )
  for (const file of files) {
    const src = readFileSync(file, 'utf8')
    for (const m of src.matchAll(
      /<(DialogTitle|SheetTitle|ConfirmDialogTitle|AlertDialogTitle|FieldLabel|Label)\b[^>]*>([\s\S]*?)<\/\1>/g,
    )) {
      const t = jsxTextToPattern(m[2] ?? '')
      if (!t.name) continue
      items.push({
        kind: TAGS[m[1] ?? ''] ?? 'campo',
        ...t,
        file: relative(FRONT, file),
      })
    }
    // The app form id ends with `-form` and is not always on the `<form>`:
    // FormShell screens pass it to the shell (`data-testid="create-user-form"`).
    const formIds = [...src.matchAll(/data-testid="([a-z0-9-]+-form)"/g)].map(
      (m) => m[1] ?? '',
    )
    for (const id of formIds)
      items.push({
        kind: 'formulario',
        name: id,
        pattern: new RegExp(`^${escape(id)}$`),
        file: relative(FRONT, file),
        dynamic: false,
      })
    // Form without an id: enters by file, and only counts as covered by a test title.
    if (/\buseForm\s*[<(]/.test(src) && formIds.length === 0)
      items.push({
        kind: 'formulario-sem-id',
        name: relative(FRONT, file),
        pattern: /$^/,
        file: relative(FRONT, file),
        dynamic: true,
      })
  }
  return items
}

export function inventory(): Array<Item> {
  const seen = new Set<string>()
  return [...routes(), ...fromSource()].filter((i) => {
    const key = `${i.kind}|${i.name}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
