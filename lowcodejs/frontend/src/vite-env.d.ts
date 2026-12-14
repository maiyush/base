/// <reference types="vite/client" />

/*
 * The `VITE_*` variables the app reads, typed (`_standards/architecture.md` §3.4).
 * No `import` here: it would turn the file into a module and break the
 * augmentation (_doc-lib/vitejs.md#env-and-mode,
 * https://vite.dev/guide/env-and-mode#intellisense-for-typescript).
 * Declaration merging only works with `interface`.
 */

interface ViteTypeOptions {
  // A `VITE_*` read without being declared below is a type error.
  strictImportMetaEnv: unknown
}

interface ImportMetaEnv {
  /** Base URL of the API, replaced at build time; checked by `src/env.ts`. */
  readonly VITE_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
