import { useEffect, useRef } from 'react'

import type { Monaco } from '#/lib/monaco-local'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import {
  STATIC_SANDBOX_TYPES,
  generateDynamicTypes,
  slugVariants,
} from './-components/code-editor'

/**
 * Hook that injects TypeScript type declarations into Monaco editor
 * Provides IntelliSense support for the sandbox API
 */
export function useMonacoTypes(
  monaco: Monaco | null,
  table?: WorkspaceTableShowResponse,
): void {
  const disposablesRef = useRef<Array<{ dispose: () => void }>>([])

  useEffect(() => {
    if (!monaco) return

    disposablesRef.current.forEach((d) => d.dispose())
    disposablesRef.current = []

    // Configure JavaScript language defaults for better IntelliSense.
    // In the monaco-editor 0.56 ESM (served from the bundle itself) the
    // namespace is `monaco.typescript`; `languages.typescript` only existed in
    // the CDN AMD build and arrives `undefined` here.
    const ts = monaco.typescript
    const jsDefaults = ts.javascriptDefaults

    jsDefaults.setCompilerOptions({
      target: ts.ScriptTarget.ES2020,
      allowNonTsExtensions: true,
      moduleResolution: ts.ModuleResolutionKind.NodeJs,
      module: ts.ModuleKind.ESNext,
      noEmit: true,
      esModuleInterop: true,
      allowJs: true,
      checkJs: true,
      strict: false,
    })

    jsDefaults.setDiagnosticsOptions({
      noSemanticValidation: false,
      noSyntaxValidation: false,
    })

    const staticLib = jsDefaults.addExtraLib(
      STATIC_SANDBOX_TYPES,
      'file:///sandbox-static.d.ts',
    )
    disposablesRef.current.push(staticLib)

    if (table?.fields && table.slug) {
      const dynamicTypes = generateDynamicTypes(table.fields)
      const dynamicLib = jsDefaults.addExtraLib(
        dynamicTypes,
        'file:///sandbox-dynamic.d.ts',
      )
      disposablesRef.current.push(dynamicLib)
    }

    if (table?.fields && table.fields.length > 0) {
      const completionProvider =
        monaco.languages.registerCompletionItemProvider('javascript', {
          triggerCharacters: ["'", '"'],
          provideCompletionItems: (
            model: ReturnType<Monaco['editor']['createModel']>,
            position: { lineNumber: number; column: number },
          ) => {
            const textUntilPosition = model.getValueInRange({
              startLineNumber: position.lineNumber,
              startColumn: 1,
              endLineNumber: position.lineNumber,
              endColumn: position.column,
            })

            // Check if we're inside field.get(' or field.set('
            const fieldGetSetMatch =
              /field\.(get|set|getAll)\s*\(\s*['"]([^'"]*)$/.test(
                textUntilPosition,
              )

            if (!fieldGetSetMatch) {
              return { suggestions: [] }
            }

            const word = model.getWordUntilPosition(position)
            const range = {
              startLineNumber: position.lineNumber,
              endLineNumber: position.lineNumber,
              startColumn: word.startColumn,
              endColumn: word.endColumn,
            }

            const suggestions: Array<{
              label: string
              kind: number
              insertText: string
              range: typeof range
              detail: string
              documentation: string
              sortText: string
            }> = []

            // Each slug, and the normalized one (with `_`) when it differs, below it.
            for (const f of table.fields) {
              slugVariants(f.slug).forEach((slug, index) => {
                let detail: string = m.tables_monaco_field_detail({
                  name: f.name,
                })
                if (index > 0) {
                  detail = m.tables_monaco_field_detail_normalized({
                    name: f.name,
                  })
                }
                suggestions.push({
                  label: slug,
                  kind: monaco.languages.CompletionItemKind.Field,
                  insertText: slug,
                  range,
                  detail,
                  documentation: m.tables_monaco_field_type({ type: f.type }),
                  sortText: String(index) + slug,
                })
              })
            }

            return { suggestions }
          },
        })
      disposablesRef.current.push(completionProvider)
    }

    return (): void => {
      disposablesRef.current.forEach((d) => d.dispose())
      disposablesRef.current = []
    }
  }, [monaco, table?.fields, table?.slug])
}

type MonacoEditorOptions = {
  minimap: { enabled: boolean }
  fontSize: number
  lineNumbers: 'on'
  scrollBeyondLastLine: boolean
  automaticLayout: boolean
  tabSize: number
  wordWrap: 'on'
  readOnly: boolean
  suggestOnTriggerCharacters: boolean
  quickSuggestions: {
    other: boolean
    comments: boolean
    strings: boolean
  }
  parameterHints: {
    enabled: boolean
  }
  suggest: {
    showKeywords: boolean
    showSnippets: boolean
    showFunctions: boolean
    showVariables: boolean
    showConstants: boolean
    showProperties: boolean
    showMethods: boolean
    insertMode: 'insert'
  }
  formatOnPaste: boolean
  formatOnType: boolean
  autoClosingBrackets: 'always'
  autoClosingQuotes: 'always'
  autoIndent: 'full'
  folding: boolean
  foldingHighlight: boolean
  showFoldingControls: 'mouseover'
}

/** The Monaco `<Editor>` options, with slug autocomplete on. */
export function getMonacoEditorOptions(
  readOnly: boolean = false,
): MonacoEditorOptions {
  return {
    minimap: { enabled: false },
    fontSize: 14,
    lineNumbers: 'on',
    scrollBeyondLastLine: false,
    automaticLayout: true,
    tabSize: 2,
    wordWrap: 'on',
    readOnly,
    // IntelliSense options
    suggestOnTriggerCharacters: true,
    quickSuggestions: {
      other: true,
      comments: false,
      strings: true,
    },
    parameterHints: {
      enabled: true,
    },
    suggest: {
      showKeywords: true,
      showSnippets: true,
      showFunctions: true,
      showVariables: true,
      showConstants: true,
      showProperties: true,
      showMethods: true,
      insertMode: 'insert',
    },
    // Better code editing
    formatOnPaste: true,
    formatOnType: true,
    autoClosingBrackets: 'always',
    autoClosingQuotes: 'always',
    autoIndent: 'full',
    folding: true,
    foldingHighlight: true,
    showFoldingControls: 'mouseover',
  }
}
