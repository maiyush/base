import { defineConfig } from '@inlang/paraglide-js'

/**
 * The one place the compiler options live: the Vite plugin (dev, build and
 * the unit tests) and the `paraglide-js compile` CLI (before lint and
 * typecheck) both read this file from the project directory, so the two
 * outputs never drift (installed types: `services/config`, paraglide-js 2.28;
 * the official pages do not cover the config file yet).
 *
 * `strategy` is declared on purpose: without it the compiler falls back to
 * `['cookie', 'globalVariable', 'baseLocale']`, and `globalVariable` leaks the
 * locale between concurrent SSR requests. URL first, then the base locale:
 * every existing address has no locale prefix and keeps resolving to pt-BR,
 * while `/es/...` and `/en/...` are the other two languages
 * (_doc-lib/paraglide.md#/strategy, https://paraglidejs.com/strategy;
 * _doc-lib/paraglide.md#/i18n-routing, https://paraglidejs.com/i18n-routing).
 *
 * `isServer` lets Vite drop the server-only branch from the browser bundle
 * (_doc-lib/paraglide.md#/compiler-options,
 * https://paraglidejs.com/compiler-options).
 */
export default defineConfig({
  outdir: './src/paraglide',
  strategy: ['url', 'baseLocale'],
  isServer: 'import.meta.env.SSR',
  // Typed `.d.ts` next to the generated JavaScript, so `tsc` checks every
  // `m.*()` call without turning on `allowJs` for the whole app.
  emitTsDeclarations: true,
})
