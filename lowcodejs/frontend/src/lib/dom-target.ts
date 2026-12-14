/**
 * The DOM boundary (`typescript.md` §2.1, "Fronteira do DOM"). A browser API
 * hands the target with a wide type (`event.target` is an `EventTarget`, a lib
 * hands an `Element`), and this is the one place where `instanceof` narrows it
 * (_doc-lib/typescript.md#docs/handbook/2/narrowing). Inside a component the
 * type comes from the source (`useRef<T>`, `event.currentTarget`).
 */

/** The target as an `Element`, or `null` when it is not one (text node, window). */
export function targetElement(
  target: EventTarget | null | undefined,
): Element | null {
  if (target instanceof Element) return target
  return null
}

/** The target as an `HTMLElement`, or `null` (SVG, text node, window). */
export function targetHTMLElement(
  target: EventTarget | null | undefined,
): HTMLElement | null {
  if (target instanceof HTMLElement) return target
  return null
}

/** The file of a `FormData` entry, or `null` when it is text or absent. */
export function formDataFile(
  entry: FormDataEntryValue | null | undefined,
): File | null {
  if (entry instanceof File) return entry
  return null
}

/** The text a `FileReader.readAsText` produced, or `null` (binary or not loaded). */
export function readerText(
  result: string | ArrayBuffer | null | undefined,
): string | null {
  if (typeof result === 'string') return result
  return null
}

/** The target as a `Node`, or `null`. */
export function targetNode(
  target: EventTarget | null | undefined,
): Node | null {
  if (target instanceof Node) return target
  return null
}
