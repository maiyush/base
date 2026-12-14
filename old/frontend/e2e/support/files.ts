import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { PNG_1PX } from './api'

/**
 * Test files generated at runtime in `fixtures-files/` (docs/USER-FLOWS.md 1.3).
 * Nothing binary is versioned: each call ensures the file exists and returns the path.
 */
const DIR = join(import.meta.dirname, '..', 'fixtures-files')

function ensure(name: string, make: () => Buffer | string): string {
  mkdirSync(DIR, { recursive: true })
  const path = join(DIR, name)
  if (!existsSync(path)) writeFileSync(path, make())
  return path
}

/** Minimal valid PDF, padded up to ~10 KB. */
function pdf(): Buffer {
  const body =
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n'
  const pad = `%${'x'.repeat(10_000)}\n`
  return Buffer.from(`${body}${pad}trailer<</Root 1 0 R>>\n%%EOF\n`)
}

/** Valid empty zip (only the "end of central directory"). */
const EMPTY_ZIP = Buffer.from([
  0x50,
  0x4b,
  0x05,
  0x06,
  ...new Array<number>(18).fill(0),
])

export const files = {
  png: (): string => ensure('pequeno.png', () => PNG_1PX),
  pdf: (): string => ensure('doc.pdf', pdf),
  txt: (): string => ensure('nota.txt', () => 'arquivo de texto de teste\n'),
  /** >= 12 MB: multipart in several parts and above the 10 MB limit. */
  big: (): string =>
    ensure('grande.bin', () => Buffer.alloc(12 * 1024 * 1024 + 17, 7)),
  zip: (): string => ensure('vazio.zip', () => EMPTY_ZIP),
  /** CSV with the header = e2e-todos-campos field names; 20 rows, 2 invalid. */
  csv: (): string =>
    ensure('import.csv', () => {
      const head = 'Texto,Inteiro,Email,Situação'
      const lines = Array.from({ length: 20 }, (_, i) => {
        const n = i + 1
        if (n === 7) return `Invalido07,abc,nao-e-email,Aberto`
        if (n === 13) return `,13,importado13@e2e.local,Fechado`
        return `Importado${String(n).padStart(2, '0')},${n},importado${n}@e2e.local,${['Fechado', 'Aberto'][n % 2]}`
      })
      return [head, ...lines].join('\n') + '\n'
    }),
  /** Simple CSV for "create table from file" (TBL-03). */
  csvNewTable: (): string =>
    ensure(
      'nova-tabela.csv',
      () =>
        [
          'Produto,Categoria,Preco,Fornecedor',
          ...Array.from(
            { length: 12 },
            (_, i) =>
              `Produto ${i + 1},${['Eletro', 'Casa', 'Moda'][i % 3]},${(i + 1) * 10},Fornecedor ${(i % 4) + 1}`,
          ),
        ].join('\n') + '\n',
    ),
  /** Minimal schema YAML (TBL-04). */
  yaml: (name = 'E2E Schema'): string =>
    ensure(`schema-${name.replace(/\W+/g, '-').toLowerCase()}.yaml`, () =>
      [
        'tables:',
        `  - name: ${name}`,
        '    style: LIST',
        '    fields:',
        '      - name: Titulo',
        '        type: TEXT_SHORT',
        '      - name: Situacao',
        '        type: DROPDOWN',
        '        options: [Novo, Feito]',
        '',
      ].join('\n'),
    ),
}

export { DIR as FILES_DIR }

function ensureDir(): void {
  mkdirSync(DIR, { recursive: true })
}

/** URL of a multipart upload part (`PUT /storage/uploads/:id/parts/:n`). */
export const UPLOAD_PART = /\/storage\/uploads\/[^/]+\/parts\/\d+$/

/** 9 MB: above one part (8 MB) and below the installation limit (10 MB). */
export const NINE_MB = 9 * 1024 * 1024

/** Binary file of `bytes` with the given name (multipart upload in N parts of 8 MB). */
export function sizedFile(name: string, bytes: number): string {
  ensureDir()
  const path = join(DIR, name)
  if (!existsSync(path)) writeFileSync(path, Buffer.alloc(bytes, 3))
  return path
}

/** Valid PNG with another name (batch and duplicates). */
export function pngNamed(name: string): string {
  ensureDir()
  const path = join(DIR, name)
  if (!existsSync(path)) writeFileSync(path, PNG_1PX)
  return path
}

/** Real `.zip` with the given PNGs inside (uses the system `zip`). */
export function zipOfPngs(name: string, inner: Array<string>): string {
  ensureDir()
  const path = join(DIR, name)
  if (existsSync(path)) return path
  const tmp = join(DIR, `zip-${name}`)
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(tmp, { recursive: true })
  for (const n of inner) writeFileSync(join(tmp, n), PNG_1PX)
  execSync(
    `cd '${tmp}' && zip -q '${path}' ${inner.map((n) => `'${n}'`).join(' ')}`,
  )
  rmSync(tmp, { recursive: true, force: true })
  return path
}

/** File with an unaccepted extension (`.exe`). */
export function exeFile(): string {
  ensureDir()
  const path = join(DIR, 'programa.exe')
  if (!existsSync(path)) writeFileSync(path, Buffer.from('MZ fake'))
  return path
}
