// Hooks the suite hangs on the browser `window` (addInitScript/evaluate) and the Monaco the
// methods screen exposes. Declaration merging requires `interface` (tooling.md §4, .d.ts override).
export {}

declare global {
  interface Window {
    __printed: number
    __e2eNoReload?: number
    __e2eDclScheme?: string
    __e2eCoverage?: (kind: string, text: string) => void
    monaco?: {
      editor: {
        getEditors: () => Array<{
          setValue: (v: string) => void
          hasTextFocus: () => boolean
          focus: () => void
        }>
      }
    }
  }
}
