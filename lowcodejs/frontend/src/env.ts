import { createIsomorphicFn } from '@tanstack/react-start'

import { z } from '@lowcodejs/shared'

/**
 * The app environment variables, checked by Zod (`safeParse`, synchronous:
 * this module is evaluated on import).
 *
 * `VITE_API_URL` is read once, when the module loads, synchronously: Vite
 * replaces it at build time (_doc-lib/vitejs.md#env-and-mode,
 * https://vite.dev/guide/env-and-mode), so it applies to the server and the
 * browser, and each installation has its own build. Without it, no guessing:
 * `vite.config.ts` fails the build and this module fails to load
 * (`_standards/frontend.md` §3.3).
 *
 * `SERVER_*` and `CSP_*` belong to the server process, read per
 * request in the `.server()` branch
 * (_doc-lib/tanstack-start.md#guide/environment-variables,
 * https://tanstack.com/start/latest/docs/framework/react/guide/environment-variables).
 */

function readProcess(name: string): string | undefined {
  // `process` does not exist in the browser; the `typeof` avoids the ReferenceError.
  if (typeof process === 'undefined') return undefined

  const fromProcess: unknown = process.env[name]
  if (typeof fromProcess === 'string' && fromProcess.trim()) {
    return fromProcess.trim()
  }

  return undefined
}

/** The failure of a schema as the one line the boot (or the request) dies with. */
function failure(error: z.ZodError): Error {
  return new Error(error.issues.map((issue) => issue.message).join('; '))
}

/**
 * The build-time variables, checked by the schema: `import.meta.env.VITE_API_URL`
 * is read literally, because Vite replaces that exact text. Missing or malformed is
 * a configuration error, and fails loudly instead of being silently ignored.
 */
const BUILD_ENVIRONMENT = z.object({
  VITE_API_URL: z
    .string({
      error:
        '[env] VITE_API_URL ausente ou inválida: defina no build do app (docs/ENV.md).',
    })
    .trim()
    .pipe(
      z.url({
        error:
          '[env] VITE_API_URL ausente ou inválida: defina no build do app (docs/ENV.md).',
      }),
    ),
})

const apiUrl = import.meta.env.VITE_API_URL
const build = BUILD_ENVIRONMENT.safeParse({ VITE_API_URL: apiUrl })
if (!build.success) throw failure(build.error)

const API_URL = build.data.VITE_API_URL

/** An absolute URL, or nothing: a malformed address is a configuration error. */
function urlOf(name: string): z.ZodType<string> {
  return z.url({ error: `[env] ${name} não é uma URL válida (docs/ENV.md).` })
}

/**
 * Server-only variable (`SERVER_*`, `CSP_*`): read from the process on every
 * call, in the `.server()` branch; it does not exist in the browser
 * (`_standards/frontend.md` §3.3; _doc-lib/tanstack-start.md#guide/environment-variables).
 */
const readServerOnly = createIsomorphicFn()
  .server((name: string): string | undefined => readProcess(name))
  .client((): string | undefined => undefined)

function serverUrl(name: string): string | undefined {
  const value = readServerOnly(name)
  if (value === undefined) return undefined

  const result = urlOf(name).safeParse(value)
  if (!result.success) throw failure(result.error)

  return result.data
}

export const Env = {
  /** The backend, at the public address, written at build time (`VITE_API_URL`). */
  API_URL,
  /**
   * The backend as seen from the SSR server: an internal Docker address the
   * browser cannot reach. No `VITE_` prefix on purpose: it never enters the
   * bundle, and on the client it is always `undefined`.
   */
  get SERVER_API_URL(): string | undefined {
    return serverUrl('SERVER_API_URL')
  },
  /** The app's own public address, for sitemap, robots and og:url. */
  get SERVER_URL(): string | undefined {
    return serverUrl('SERVER_URL')
  },
  /**
   * The enforced Content-Security-Policy in production (TASKS 1.29,
   * `_standards/frontend.md` §3.3). On by default; `CSP_ENFORCE=false` turns it
   * off while the final test round has not yet proven Monaco, bpmn-js and
   * form-js under it. The report-only header always goes out. Server only.
   */
  get CSP_ENFORCE(): boolean {
    return readServerOnly('CSP_ENFORCE') !== 'false'
  },
  /**
   * The public origins of the storage buckets (S3/R2), comma-separated: the
   * only hosts besides the API that the enforced CSP lets into `img-src` and
   * `connect-src` (régua #235). The browser PUTs presigned parts and loads
   * images straight from there. The endpoint lives in the backend Setting, at
   * runtime, so the web service repeats its origin here. Server only.
   */
  get CSP_STORAGE_ORIGINS(): Array<string> {
    const raw = readServerOnly('CSP_STORAGE_ORIGINS') ?? ''
    return raw
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => {
        const result = urlOf('CSP_STORAGE_ORIGINS').safeParse(item)
        if (!result.success) throw failure(result.error)

        return new URL(result.data).origin
      })
  },
  /**
   * Lets the Google scripts of the Drive integration into the enforced CSP
   * (`accounts.google.com`, `apis.google.com`, `www.gstatic.com`: the sign-in
   * token and the file Picker load from there). Off by default: whoever does
   * not use the integration keeps the narrow allowlist. Server only.
   */
  get CSP_GOOGLE_DRIVE(): boolean {
    return readServerOnly('CSP_GOOGLE_DRIVE') === 'true'
  },
}
