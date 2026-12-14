import { paraglideVitePlugin } from '@inlang/paraglide-js'
import babel from '@rolldown/plugin-babel'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

/**
 * The test config, separate from the app one.
 *
 * Without it Vitest loads the whole `vite.config.ts`, and the server plugins
 * (`nitro`, `tanstackStart`) come up along: on Vite 8 the module runner
 * tried to evaluate a server module as CommonJS (`module is not defined` in
 * `react/index.js`) before the first test. The tests are for `lib/`,
 * hooks and isolated components; they need the `#/*` alias, JSX and the
 * compiled messages, and that is all.
 */
export default defineConfig({
  // Paraglide here too: a component that calls `m.*()` imports the compiled
  // `src/paraglide/`, which is not versioned.
  // The React Compiler too: the component tests run the code the app ships.
  plugins: [
    paraglideVitePlugin({ project: './project.inlang' }),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    // The test sits next to the module, always `*.test.ts(x)` (`_standards/tooling.md`
    // §7). `scripts/` stays outside `src/` and comes in through the other glob.
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    setupFiles: ['./src/test/isomorphic-fn.setup.ts'],
    // `src/env.ts` fails to load without the API URL (frontend.md §3.3).
    env: { VITE_API_URL: 'http://localhost:3000' },
    // CSS outside `include` becomes an empty string, even with `?raw`: `styles.test.ts`
    // reads the raw `styles.css` and, without this, every assertion in it runs over ''
    // (installed type `test.css`, vitest 5; pagina oficial nao conferida).
    css: { include: [/src\/styles\.css/] },
    // Testing Library unmounts after each test only when `afterEach` is a global
    // (_doc-lib/vitest.md#config/globals). Tests still import from `vitest`.
    globals: true,
  },
})
