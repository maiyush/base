import Editor from '@monaco-editor/react'
import {
  ArrowRightIcon,
  BookOpenIcon,
  CheckCircleIcon,
  EraserIcon,
  FileTextIcon,
  PlayIcon,
  UploadIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import React from 'react'
import { toast } from 'sonner'

import {
  PageHeader,
  PageHeaderBack,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Button, buttonVariants } from '#/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Spinner } from '#/components/ui/spinner'
import { HTTPError } from '#/integrations/tanstack-query/http'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useSchemaImportMutation } from '#/integrations/tanstack-query/mutations/table'
import { cn } from '#/lib/cn'
import { detached } from '#/lib/detached'
import { handleApiError } from '#/lib/handle-api-error'
import { useLocalMonaco } from '#/lib/monaco-local'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableSchemaImportResponse } from '@lowcodejs/shared'

import { SchemaReference } from './schema-reference'

const EXAMPLE_YAML = `# Schema de exemplo, cobre os tipos mais comuns
# Consulte a "Referência" desta tela para todos os tipos suportados.

tables:
  - name: Clientes
    visibility: PRIVATE       # opcional: PRIVATE | RESTRICTED | OPEN | FORM | PUBLIC
    style: LIST               # opcional: LIST | GALLERY | CARD | KANBAN | CALENDAR | ...
    fields:
      - name: Nome Completo
        type: TEXT_SHORT
        required: true

      - name: Email
        type: TEXT_SHORT
        format: EMAIL           # formatos: EMAIL, URL, PHONE, CPF, CNPJ, INTEGER, DECIMAL...
        required: true

      # "Numeros" no LowCodeJS sao TEXT_SHORT + format INTEGER/DECIMAL.
      - name: Idade
        type: TEXT_SHORT
        format: INTEGER

      - name: Status
        type: DROPDOWN
        options:
          - label: Ativo
            color: "#22c55e"
          - label: Inativo
            color: "#ef4444"

      - name: Aniversario
        type: DATE
        format: DD_MM_YYYY      # ou: dd/MM/yyyy (chave OU valor sao aceitos)

      - name: Avatar
        type: FILE

  - name: Pedidos
    fields:
      - name: Codigo
        type: TEXT_SHORT
        required: true

      - name: Total
        type: TEXT_SHORT
        format: DECIMAL         # ex: 199.99

      - name: Cliente
        type: RELATIONSHIP
        relationship:
          table: clientes       # SLUG da tabela (nao o nome): no mesmo schema OU ja existente no banco
          field: nome-completo  # SLUG do campo: o "name" em kebab-case, sem acento

      - name: Vendedor
        type: USER

      - name: Observacoes
        type: TEXT_LONG
        format: RICH_TEXT
`

export function TableSchemaImport(): React.JSX.Element {
  const fileInputRef = React.useRef<HTMLInputElement>(null)
  const [yamlContent, setYamlContent] = React.useState('')
  const isMonacoReady = useLocalMonaco()
  const [result, setResult] =
    React.useState<WorkspaceTableSchemaImportResponse | null>(null)
  const [validationErrors, setValidationErrors] = React.useState<Record<
    string,
    string
  > | null>(null)
  const [referenceOpen, setReferenceOpen] = React.useState(true)

  const schemaImport = useSchemaImportMutation({
    async onSuccess(data, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['tables']])
      setResult(data)
      setValidationErrors(null)
      if (data.created.length > 0) {
        const created = m.tables_schema_import_tables_created({
          count: data.created.length,
        })
        if (data.errors.length > 0) {
          // "1 com erro" in a green toast looked like success: the reason is in the
          // error cards below the result.
          toast.warning(m.tables_schema_import_schema_imported_errors(), {
            description: m.tables_schema_import_errors_see_details_below({
              created,
              count: data.errors.length,
            }),
          })
          return
        }
        toast.success(m.tables_schema_import_schema_imported(), {
          description: created,
        })
      }
    },
    onError(error) {
      setResult(null)
      const apiErrors = HTTPError.from(error)?.errors
      if (apiErrors && Object.keys(apiErrors).length > 0) {
        setValidationErrors(apiErrors)
      } else {
        setValidationErrors(null)
        handleApiError(error, {
          context: m.feedback_schema_import_error_importing_schema(),
        })
      }
    },
  })

  /** New content in the editor: the result and the errors belonged to the previous one. */
  function loadYaml(text: string): void {
    setYamlContent(text)
    setResult(null)
    setValidationErrors(null)
  }

  async function handleFileUpload(
    event: React.ChangeEvent<HTMLInputElement>,
  ): Promise<void> {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    loadYaml(await file.text())
  }

  function handleSubmit(): void {
    if (!yamlContent.trim()) return
    setResult(null)
    setValidationErrors(null)
    schemaImport.mutate({ yaml: yamlContent })
  }

  return (
    <PageShell>
      {/* The same header as the other screens (arrow + title + description). */}
      <PageShellHeader>
        <div className="flex min-w-0 flex-col gap-0.5">
          <PageHeader>
            <PageHeaderBack
              nativeButton={false}
              render={
                <Link
                  role={undefined}
                  to="/tables/new"
                />
              }
            />
            <PageHeaderTitle>
              {m.tables_schema_import_import_schema()}
            </PageHeaderTitle>
          </PageHeader>
          <p className="text-sm text-muted-foreground">
            {m.tables_schema_import_paste_upload_yaml_file_create()}{' '}
            <Button
              variant="link"
              onClick={() => setReferenceOpen(true)}
              className="h-auto p-0 text-sm underline underline-offset-2 hover:no-underline"
            >
              {m.tables_schema_import_reference()}
            </Button>{' '}
            {/* The panel only sits beside it from `xl` up; below that it opens
                under the editor, through the "Ver referência" button. */}
            <span className="hidden xl:inline">
              {m.tables_schema_import_side()}
            </span>
            <span className="xl:hidden">
              {m.tables_schema_import_view_reference_button()}
            </span>{' '}
            {m.tables_schema_import_supported_types()}
          </p>
        </div>
      </PageShellHeader>

      <PageShellContent className="p-4 sm:p-6">
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(280px,340px)] gap-6 flex-1 min-h-0">
          <div className="flex flex-col gap-3 min-h-125">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <UploadIcon data-icon="inline-start" />
                {m.tables_schema_import_upload_yaml()}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => loadYaml(EXAMPLE_YAML)}
              >
                <FileTextIcon data-icon="inline-start" />
                {m.tables_schema_import_view_example()}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => loadYaml('')}
              >
                <EraserIcon data-icon="inline-start" />
                {m.common_clear()}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="xl:hidden"
                aria-expanded={referenceOpen}
                onClick={() => setReferenceOpen((v) => !v)}
              >
                <BookOpenIcon data-icon="inline-start" />
                {referenceOpen && m.tables_schema_import_hide_reference()}
                {!referenceOpen && m.tables_schema_import_view_reference()}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".yaml,.yml,text/yaml"
                className="hidden"
                onChange={detached(handleFileUpload)}
              />
              <div className="flex-1" />
              <Button
                size="sm"
                onClick={handleSubmit}
                disabled={!yamlContent.trim() || schemaImport.isPending}
              >
                {schemaImport.isPending && <Spinner data-icon="inline-start" />}
                {!schemaImport.isPending && (
                  <PlayIcon data-icon="inline-start" />
                )}
                {schemaImport.isPending && m.tables_schema_import_importing()}
                {!schemaImport.isPending &&
                  m.tables_schema_import_import_schema()}
              </Button>
            </div>

            <div className="flex-1 min-h-100 rounded-md border overflow-hidden">
              {isMonacoReady && (
                <Editor
                  height="100%"
                  defaultLanguage="yaml"
                  language="yaml"
                  value={yamlContent}
                  onChange={(value) => setYamlContent(value ?? '')}
                  theme="vs-dark"
                  options={{
                    minimap: { enabled: false },
                    fontSize: 13,
                    lineNumbers: 'on',
                    scrollBeyondLastLine: false,
                    wordWrap: 'on',
                    tabSize: 2,
                  }}
                />
              )}
            </div>

            {validationErrors && (
              <Alert
                variant="destructive"
                className="border-destructive/40 bg-destructive/5"
              >
                <WarningCircleIcon />
                <AlertTitle className="font-semibold">
                  {m.tables_schema_import_invalid_schema_fix_fields_below()}
                </AlertTitle>
                <AlertDescription>
                  <ul className="flex flex-col gap-1.5 text-xs">
                    {Object.entries(validationErrors).map(([path, message]) => (
                      <li
                        key={path}
                        className="leading-snug"
                      >
                        <code className="text-caption text-muted-foreground">
                          {path}
                        </code>
                        <span className="text-destructive/90 ml-2">
                          {message}
                        </span>
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            {result && (
              <div className="flex flex-col gap-2">
                {result.created.length > 0 && (
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {m.tables_schema_import_created({
                      count: result.created.length,
                    })}
                  </h2>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {result.created.map((table) => (
                    <Card
                      key={table.slug}
                      className="border-success/30 bg-success/5"
                    >
                      <CardHeader className="pb-2">
                        <CardTitle className="flex items-center gap-2 text-sm">
                          <CheckCircleIcon className="size-4 text-success" />
                          {table.name}
                        </CardTitle>
                        <CardDescription className="text-xs">
                          slug: <code>{table.slug}</code>{' '}
                          {m.tables_schema_import_fields({
                            fieldCount: table.fieldCount,
                          })}
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Link
                          to="/tables/$slug"
                          params={{ slug: table.slug }}
                          className={cn(
                            buttonVariants({
                              variant: 'link',
                              size: 'xs',
                              className: 'px-0',
                            }),
                          )}
                          data-slot="button"
                        >
                          {m.tables_schema_import_open_table()}
                          <ArrowRightIcon data-icon="inline-end" />
                        </Link>
                      </CardContent>
                    </Card>
                  ))}
                </div>

                {result.errors.length > 0 && (
                  <>
                    <h2 className="mt-3 text-xs font-semibold uppercase tracking-wide text-destructive">
                      {m.tables_schema_import_partial_errors({
                        count: result.errors.length,
                      })}
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {result.errors.map((err, idx) => (
                        <Alert
                          key={`${err.name}-${idx}`}
                          variant="destructive"
                          className="border-destructive/40 bg-destructive/5"
                        >
                          <WarningCircleIcon />
                          <AlertTitle>{err.name}</AlertTitle>
                          <AlertDescription className="text-xs">
                            {err.message}
                          </AlertDescription>
                        </Alert>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <aside
            data-open={referenceOpen || undefined}
            className="hidden flex-col gap-3 min-h-0 overflow-auto rounded-md border bg-background p-3 data-open:flex xl:flex"
          >
            <SchemaReference />
          </aside>
        </div>
      </PageShellContent>
    </PageShell>
  )
}
