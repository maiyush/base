import { FIELD_FORMAT } from '#/lib/entity'

/**
 * Number in Brazilian format, mirror of `backend/app/core/field-rules.ts`.
 * CPF and CNPJ are the value objects of `@lowcodejs/shared`.
 */

/**
 * Decimal typed as in Brazil (`1.234,56`, `31,5`) or as the API stores it
 * (`1234.56`). Without a comma, the dot is decimal, as the backend reads it.
 */
export const DECIMAL_INPUT_REGEX =
  /^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$|^-?\d+(?:\.\d+)?$/

/** The decimal in the form the API stores (`1234.56`), or the text as it came. */
export function normalizeDecimal(value: string): string {
  const trimmed = value.trim()
  if (!trimmed.includes(',')) return trimmed
  if (!DECIMAL_INPUT_REGEX.test(trimmed)) return trimmed
  return trimmed.replace(/\./g, '').replace(',', '.')
}

const decimalFormatters = new Map<number, Intl.NumberFormat>()

/**
 * The stored decimal (`1234.56`) as the screen shows it (`1.234,56`): at least 2
 * places, so the column stays aligned ("10,00", "5,50"), and at most the ones the
 * value has (cap 10), so what was typed is not rounded. Text that is not a
 * number comes back as it came.
 */
export function formatDecimal(value: string): string {
  const trimmed = value.trim()
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) return value

  const fraction = trimmed.split('.')[1] ?? ''
  const digits = Math.min(Math.max(fraction.length, 2), 10)
  let formatter = decimalFormatters.get(digits)
  if (!formatter) {
    formatter = new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: digits,
    })
    decimalFormatters.set(digits, formatter)
  }
  return formatter.format(Number(trimmed))
}

/** The stored decimal as it goes into the form field (`1234,56`). */
export function decimalToInput(value: string): string {
  if (!/^-?\d+\.\d+$/.test(value.trim())) return value
  return value.trim().replace('.', ',')
}

const countFormatter = new Intl.NumberFormat('pt-BR')

/** A count with the pt-BR thousands separator (`12.400`). */
export function formatCount(value: number): string {
  return countFormatter.format(value)
}

/**
 * Bridge between `NumberField` (number | null) and a value stored as text: the
 * settings form stores numbers as text, and the calendar reminder travels
 * as text in the group. Empty or invalid becomes `null`.
 */
export function numberFieldValue(value: string): number | null {
  if (value.trim() === '') return null
  const parsed = Number(value)
  if (Number.isNaN(parsed)) return null
  return parsed
}

export function numberFieldText(value: number | null): string {
  if (value === null) return ''
  return String(value)
}

const fileSizeFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

const FILE_SIZE_UNITS: ReadonlyArray<{
  readonly bytes: number
  readonly unit: string
}> = [
  { bytes: 1024 ** 3, unit: 'GB' },
  { bytes: 1024 ** 2, unit: 'MB' },
  { bytes: 1024, unit: 'KB' },
]

/**
 * Readable file size, with the pt-BR decimal comma (`1,5 MB`). It lived
 * copied in the settings screen, in the setup upload step and in the
 * `file-upload` list (which wrote it with a dot).
 */
export function formatFileSize(bytes: number): string {
  for (const { bytes: size, unit } of FILE_SIZE_UNITS) {
    if (bytes >= size)
      return `${fileSizeFormatter.format(bytes / size)} ${unit}`
  }
  return `${bytes} bytes`
}

/** Edit and navigation keys every field accepts. */
const EDITING_KEYS: ReadonlyArray<string> = [
  'Backspace',
  'Delete',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'Tab',
  'Enter',
  'Escape',
]

/** Characters each number format accepts besides digits. */
const EXTRA_CHARS_BY_FORMAT: Record<string, ReadonlyArray<string>> = {
  [FIELD_FORMAT.INTEGER]: ['-'],
  [FIELD_FORMAT.DECIMAL]: ['-', '.', ','],
}

type KeyLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>

/**
 * `true` when the key must be blocked in the number field.
 *
 * The allowed list did not look at modifiers: Ctrl/Cmd+C, V, A, X and Z fell
 * into `preventDefault` along with letters, and the number field did not allow
 * copy, paste, select all or undo. Home, End and Enter were also
 * left out.
 */
export function blocksNumericKey(
  format: string | null | undefined,
  event: KeyLike,
): boolean {
  const extra = EXTRA_CHARS_BY_FORMAT[format ?? '']
  if (!extra) return false
  if (event.ctrlKey || event.metaKey || event.altKey) return false
  if (EDITING_KEYS.includes(event.key)) return false
  if (/^\d$/.test(event.key)) return false
  return !extra.includes(event.key)
}
