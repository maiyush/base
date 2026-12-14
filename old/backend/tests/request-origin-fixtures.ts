import type { CallbackHandler } from 'superagent'
import supertest from 'supertest'

/**
 * Every spec request goes out as the app page would send it: with the app's
 * `Origin`, unless the spec set one (an empty one stands for "no Origin").
 * Writes with the session cookie and no allowlisted Origin get 403 (TASKS 1.17,
 * `app/hooks/csrf-origin`); without this, every write spec would be measuring the
 * CSRF barrier instead of its route. Shared by the `e2e` and `import` setups: the
 * import one lacked it and its whole suite answered 403 (TASKS 20.32).
 */
let patched = false

export function sendRequestsFromTheApp(): void {
  // With `isolate: false` the setup runs once per file in the same module cache:
  // the prototype is patched only the first time.
  if (patched) return
  patched = true
  // eslint-disable-next-line @typescript-eslint/unbound-method -- keeps the original `end` to call it with `.call(this)` in the replacement below
  const sendRequest = supertest.Test.prototype.end
  supertest.Test.prototype.end = function (
    this: supertest.Test,
    callback?: CallbackHandler,
  ): supertest.Test {
    if (this.get('Origin') === undefined)
      this.set('Origin', process.env.APP_CLIENT_URL ?? 'http://localhost:5173')
    return sendRequest.call(this, callback)
  }
}
