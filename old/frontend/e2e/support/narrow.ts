/**
 * Narrowing at the suite boundary, without `as` or `!` (`_standards/typescript.md` §1).
 */

/**
 * The value that may be missing (array index, `find` item, regex group), or the test
 * stops there saying what was missing. Without this, the `undefined` went on and the failure showed up
 * far from the cause.
 */
export function defined<T>(
  value: T | null | undefined,
  what = 'valor esperado',
): T {
  if (value === undefined || value === null) throw new Error(`${what} ausente`)
  return value
}

/**
 * The `any` body coming from `@playwright/test` (`APIResponse.json()`) and from `JSON.parse`,
 * with the type the test expects from it. `any` assigns to `T` without an assertion: this is the boundary.
 */
export function typed<T>(value: ReturnType<typeof JSON.parse>): T {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return -- the one boundary where the suite's `any` body takes the type the spec expects
  return value
}

/**
 * The text of a loose value of the JSON body (`Record<string, unknown>`) to compare or
 * record. Scalars and lists come out as `String()` wrote them; an object comes out as JSON, instead
 * of the `[object Object]` that hid what arrived (typescript-eslint.io/rules/no-base-to-string).
 */
export function asText(value: unknown): string {
  if (typeof value === 'object' && value !== null && !Array.isArray(value))
    return JSON.stringify(value)
  return String(value)
}
