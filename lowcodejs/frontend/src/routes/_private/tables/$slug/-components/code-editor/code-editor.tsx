import Editor from '@monaco-editor/react'
import { useState } from 'react'

import { FieldTitle } from '#/components/ui/field'
import { Skeleton } from '#/components/ui/skeleton'
import { useLocalMonaco } from '#/lib/monaco-local'
import type { Monaco } from '#/lib/monaco-local'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { CodeEditorInfoModal } from './code-editor-info-modal'
import type { HookType } from './tutorial-content'
import { getMonacoEditorOptions, useMonacoTypes } from '../../-use-monaco-types'

/** What the editor shows while the field is empty. */
const DEFAULT_IIFE_TEMPLATE = `(async () => {
  // Escreva seu codigo aqui
  // Use await para operacoes assincronas (email.send, email.sendTemplate)
  // Exemplo: field.set('status', 'aprovado');
  
})();`

type CodeEditorProps = {
  readonly value: string
  readonly onChange: (value: string) => void
  readonly label?: string
  readonly table?: WorkspaceTableShowResponse
  readonly hook?: HookType
  readonly readOnly?: boolean
  readonly height?: string
}

export function CodeEditor({
  value,
  onChange,
  label = m.kit_code_editor_javascript_editor(),
  table,
  hook,
  readOnly = false,
  height = '300px',
}: CodeEditorProps): React.JSX.Element {
  const [monaco, setMonaco] = useState<Monaco | null>(null)
  const isMonacoReady = useLocalMonaco()

  useMonacoTypes(monaco, table)

  const editorValue = value || DEFAULT_IIFE_TEMPLATE

  const handleEditorMount = (
    _editor: unknown,
    monacoInstance: Monaco,
  ): void => {
    setMonaco(monacoInstance)
  }

  return (
    <div
      data-slot="code-editor"
      data-testid="code-editor"
      className="flex flex-col gap-2"
    >
      <div className="flex items-center gap-2">
        <FieldTitle>{label}</FieldTitle>
        <CodeEditorInfoModal
          table={table}
          label={label}
          hook={hook}
        />
      </div>

      <div className="border rounded-md overflow-hidden">
        {!isMonacoReady && (
          <Skeleton
            className="w-full rounded-none"
            style={{ height }}
          />
        )}
        {isMonacoReady && (
          <Editor
            height={height}
            defaultLanguage="javascript"
            value={editorValue}
            onChange={(val) => onChange(val || '')}
            onMount={handleEditorMount}
            options={getMonacoEditorOptions(readOnly)}
          />
        )}
      </div>
    </div>
  )
}
