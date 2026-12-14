import { numberFieldValue } from '#/lib/br-number'

/**
 * The value a kit field (`FieldNumber`, `FieldSelect`, the group selector)
 * reads from React Hook Form. The same field is used by forms whose contract
 * keeps the value as text or as number, single or list, and React Hook Form
 * hands it as the form stored it. This is the boundary where that union
 * becomes the one shape the control draws (`typescript.md` §2.1); the
 * component never asks the type.
 */
/**
 * The text of a field error from `formState.errors`: React Hook Form types a
 * nested error's `message` wider than text, so only text passes.
 */
export function fieldErrorText(message: unknown): string | undefined {
  if (typeof message === 'string') return message
  return undefined
}

/**
 * The first error message inside a `formState.errors` node, at any depth (a
 * list of columns, an option inside a column). `Reflect.get` and not indexing:
 * the node is a React Hook Form object of unknown nesting.
 */
export function firstErrorMessage(node: unknown): string | null {
  if (!node || typeof node !== 'object') return null

  if ('message' in node && typeof node.message === 'string' && node.message) {
    return node.message
  }

  for (const key of Object.keys(node)) {
    const found = firstErrorMessage(Reflect.get(node, key))
    if (found) return found
  }

  return null
}

export class KitFieldValue {
  /** The number a `NumberField` draws: the number itself, or the stored text parsed. */
  static number(value: number | string | null): number | null {
    if (typeof value === 'number') return value
    if (typeof value === 'string') return numberFieldValue(value)
    return null
  }

  /** The text a `Select` works with: a number field keeps the number as text. */
  static text(value: string | number): string {
    if (typeof value === 'number') return String(value)
    return value
  }

  /**
   * The ids of a multiple selector. The same field may have been filled as a
   * single string before "Permitir múltiplos" was turned on.
   */
  static ids(value: Array<string> | string): Array<string> {
    if (Array.isArray(value)) return value
    if (value) return [value]
    return []
  }

  /** Whether the stored value is already the list a multiple field keeps. */
  static isList(value: unknown): boolean {
    return Array.isArray(value)
  }

  /**
   * The ids of a choice field, from the ids or the combobox options it may
   * hold, single or list; what has neither shape falls out.
   */
  static optionIds(
    value:
      | { readonly value: string }
      | ReadonlyArray<{ readonly value: string }>
      | string
      | ReadonlyArray<string>
      | null,
  ): Array<string> {
    if (!value) return []
    const values: ReadonlyArray<{ readonly value: string } | string> = [
      value,
    ].flat()
    const ids: Array<string> = []
    for (const item of values) {
      if (typeof item === 'string') ids.push(item)
      else if (typeof item === 'object') ids.push(String(item.value))
    }
    return ids.filter(Boolean)
  }

  /**
   * The combobox options a USER field holds; a value that is not a list gives
   * `empty` (a stable constant, so a memo that reads it does not recompute).
   */
  static options<TOption>(
    value: ReadonlyArray<TOption> | null,
    empty: ReadonlyArray<TOption>,
  ): ReadonlyArray<TOption> {
    if (value !== null && KitFieldValue.isList(value)) return value
    return empty
  }
}
