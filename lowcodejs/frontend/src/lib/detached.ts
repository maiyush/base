import { swallowHTTPError } from './form-errors'

/**
 * An async callback where the caller expects a `void` return (JSX attribute like
 * `onSubmit`/`onClick`, `onPageChange` prop, `refetch`): the return becomes
 * `undefined` and the rejection has an owner. The API error was already shown by the
 * mutation `onError` (`swallowHTTPError`); the rest is a bug and keeps bubbling up.
 *
 * The rule docs say to replace the async function with a named one that handles the
 * rejection (_doc-lib/eslint.md#rules/no-misused-promises,
 * typescript-eslint.io/rules/no-misused-promises).
 */
export function detached<TArgs extends Array<unknown>>(
  task: (...args: TArgs) => Promise<unknown>,
): (...args: TArgs) => void {
  return function runDetached(...args: TArgs): void {
    settle(task(...args))
  }
}

/**
 * The already created promise, with the same rejection owner as `detached`. For the
 * handler that reads a ref: `detached(handler)` called in render makes the React
 * Compiler see the ref read during render, and
 * `onClick={() => settle(handler())}` only creates it on the event
 * (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
 */
export function settle(pending: Promise<unknown>): void {
  void pending.catch(swallowHTTPError)
}
