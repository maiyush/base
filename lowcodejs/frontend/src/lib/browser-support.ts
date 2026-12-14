/**
 * What the running browser offers, asked once here and not in the middle of a
 * component (`typescript.md` §2.1). The type says the API exists, the browser
 * does not always agree: `crypto.randomUUID` only exists in a secure context,
 * jsdom has no `IntersectionObserver`, an old engine has no `matchMedia`.
 *
 * This is feature detection, not the client/server split: code that diverges
 * between the two uses `createIsomorphicFn()` (`frontend.md` §3), and every
 * function here runs only in the browser (an effect, an event handler).
 */

/** `crypto.randomUUID` is there (https and localhost; not plain http). */
export function canRandomUUID(): boolean {
  return typeof globalThis.crypto.randomUUID === 'function'
}

/** `IntersectionObserver` is there (absent in jsdom and very old engines). */
export function canObserveIntersection(): boolean {
  return typeof IntersectionObserver !== 'undefined'
}

/** `window.matchMedia` is there (absent in jsdom without a stub). */
export function canMatchMedia(): boolean {
  return 'matchMedia' in window
}
