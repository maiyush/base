import { paraglideVitePlugin } from '@inlang/paraglide-js'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import { defineConfig, loadEnv } from 'vite'

/**
 * The response security headers.
 *
 * Framing (`X-Frame-Options` and `frame-ancestors`) and the content
 * policy do not live here: the first changes per path (the table page
 * accepts being framed by the embed code, the rest does not), the second carries a
 * nonce that changes on every request, and Nitro's header rule is
 * static. Both come from the Start request middleware (`src/start.ts`,
 * `src/lib/content-security-policy.ts`, `src/lib/frame-policy.ts`).
 *
 * `Strict-Transport-Security` without `includeSubDomains`: the browser only honors the
 * header received over https, so an installation on plain http feels
 * nothing. `includeSubDomains` was left out because it speaks for domains that
 * this app does not control; an internal subdomain still on http would stop
 * opening, and the cost of finding that out is a year of cache in the browser of whoever
 * visited.
 *
 * `Permissions-Policy` turns off what this application never asks for. It is not theory:
 * the permission list also applies to whatever is embedded, and a
 * third-party extension rendered here inherits what the document did not deny.
 *
 * `Cross-Origin-Opener-Policy: same-origin-allow-popups` cuts `window.opener` when another
 * origin opens this app, which is the channel for a page to tamper with this window. Not
 * `same-origin`: the Google Drive sign-in runs in a popup this app opens on
 * `accounts.google.com` and hands the token back through the opener. Under `same-origin` the
 * popup lost the opener, Google ended the flow as `popup_closed` and every click showed "não
 * foi autorizado" (seen on dev, 2026-10-28). The other popups are outgoing links, and already
 * carry `rel="noopener"`.
 */
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000',
  'Permissions-Policy':
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=()',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
} as const

/**
 * The build without the API URL fails (`_standards/frontend.md` §3.3): the
 * `VITE_API_URL` goes into the bundle at build time, and a site published without it would send
 * login and password to a guess. The `.env*` files are not in `process.env` while
 * the config runs, hence `loadEnv` (_doc-lib/vitejs.md#config,
 * https://vite.dev/config/#using-environment-variables-in-config).
 */
export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    const apiUrl = loadEnv(mode, process.cwd(), 'VITE_').VITE_API_URL?.trim()
    if (!apiUrl || !URL.canParse(apiUrl)) {
      throw new Error(
        'VITE_API_URL ausente ou invalida: o build do app precisa da URL publica da API (docs/ENV.md).',
      )
    }
  }

  return {
    server: {
      port: 5173,
      host: true,
      // Vite skips Playwright's default `test-results/`, not the `e2e/results/` this suite writes
      // to: each trace file written mid-run reloaded the page under test
      // (vite.dev/config/server-options#server-watch).
      watch: { ignored: ['**/e2e/results/**'] },
    },
    // The tsconfig `paths` (`#/*`) through Vite 8 itself, instead of the
    // `vite-tsconfig-paths` plugin (vite.dev/config/shared-options#resolve-tsconfigpaths).
    // It applies to the files in the tsconfig `include`: `**/*.ts` and `**/*.tsx`.
    resolve: {
      tsconfigPaths: true,
    },
    plugins: [
      nitro({
        preset: 'node-server',
        // The final server bundle is Nitro's Rolldown one, which gathers
        // `node_modules` into `_libs/`. It put `clsx` (from `cn()`, imported
        // by every screen) in the same chunk as bpmn-js: loading `cn()`
        // executed `@bpmn-io/draggle`, which touches `window` at the module top level,
        // and every request answered 500. `strictExecutionOrder` keeps each
        // module executing only when it is imported, in source order
        // (rolldown.rs/reference/OutputOptions.strictExecutionOrder).
        rolldownConfig: {
          output: { strictExecutionOrder: true },
        },
        routeRules: {
          '/**': { headers: SECURITY_HEADERS },
          // Hashed build files: the name changes when the content does, so the
          // browser keeps them for a year without asking. Nitro adds the same
          // rule on its own; written here so it does not depend on that default.
          '/assets/**': {
            headers: { 'cache-control': 'public, max-age=31536000, immutable' },
          },
        },
      }),
      tailwindcss(),
      // Compiles `messages/*.json` into `src/paraglide/` before any module
      // resolves it; the compiler options live in
      // `project.inlang/paraglide.config.ts`, shared with the CLI
      // (_doc-lib/paraglide.md#/tanstack-start, https://paraglidejs.com/tanstack-start).
      paraglideVitePlugin({ project: './project.inlang' }),
      tanstackStart({
        router: {
          routeToken: 'layout',
          // A test next to the route (`$.spec.ts`) is not a route: without this the generator
          // evaluates it, does not find `Route` and warns at build time.
          routeFileIgnorePattern: '\\.(spec|test)\\.tsx?$',
        },
      }),
      react(),
      // React Compiler through Babel, after the React plugin, over the already
      // processed JSX: memoizes components and hooks without hand-written `useMemo`/`useCallback`
      // (_standards/frontend.md §9.1; _doc-lib/vitejs.md#using-plugins;
      // `@vitejs/plugin-react` 6 README, "Babel React Compiler"). The
      // `@babel/core` stays on 7: `babel-plugin-react-compiler` 1.0 depends on
      // `@babel/types` 7, and on Babel 8 every component with a default value in
      // props destructuring fell into CompileError (BuildHIR::lowerAssignment,
      // AssignmentPattern) and came out without memo (measured in the build: 1778 against 1999
      // memo slots in the client bundle).
      babel({ presets: [reactCompilerPreset()] }),
    ],
  }
})
