import { UploadSimpleIcon } from '@phosphor-icons/react'
import React from 'react'
import { useWatch } from 'react-hook-form'
import { toast } from 'sonner'

import { FieldText } from '#/components/common/dynamic-table'
import type { DialogTrigger } from '#/components/ui/dialog'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { useMutationForm } from '#/hooks/use-mutation-form'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FieldIdPrefixProvider } from '#/integrations/react-hook-form/use-field-validation'
import { useWorkspaceImportMutation } from '#/integrations/tanstack-query/mutations/workspace'
import { guardSubmit } from '#/lib/form-errors'
import { isRecord, recordText } from '#/lib/payload-guard'
import { workspaceFormMessages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import { AdministratorWorkspaceImportValidator } from '@lowcodejs/shared'
import type {
  AdministratorWorkspaceShowResponse,
  Infer,
  JsonObject,
} from '@lowcodejs/shared'

import {
  WorkspaceDialog,
  WorkspaceDialogFooter,
  workspaceSaved,
} from './workspace-dialog'

/** Workspace import from an exported package. */
export function WorkspaceImportDialog(
  props: React.ComponentProps<typeof DialogTrigger>,
): React.JSX.Element {
  return (
    <WorkspaceDialog
      {...props}
      title={m.workspaces_import_dialog_import_environment()}
      description={m.workspaces_import_dialog_creates_new_environment_exported_file()}
      body={<WorkspaceImportForm />}
    />
  )
}

/** The package, as it came from the file, plus the name the export suggests. */
type ParsedPackage = {
  readonly name: string
  readonly slug: string
  readonly description: string | null
  readonly package: JsonObject | null
}

/**
 * Reads the file envelope. Only enough to fill the fields: whoever
 * really validates the package is the backend, which already knows how to reject an incompatible
 * version; duplicating that check here would only leave it outdated.
 */
function parsePackage(raw: string): ParsedPackage | null {
  const parsed: unknown = JSON.parse(raw)
  if (!isRecord(parsed)) return null

  const envelope = parsed.workspace
  let name = ''
  let slug = ''
  let description: string | null = null

  if (isRecord(envelope)) {
    name = recordText(envelope, 'name') ?? ''
    slug = recordText(envelope, 'slug') ?? ''
    description = recordText(envelope, 'description') ?? null
  }

  let pkg: JsonObject | null = null
  if (isRecord(parsed.package)) pkg = parsed.package

  return { name, slug, description, package: pkg }
}

type ImportValues = Infer<typeof AdministratorWorkspaceImportValidator>

const IMPORT_DEFAULTS: ImportValues = {
  name: '',
  slug: '',
  description: null,
  package: null,
}

function WorkspaceImportForm(): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const { form, isPending, onSubmit } = useMutationForm({
    validator: AdministratorWorkspaceImportValidator,
    messages: workspaceFormMessages,
    defaults: IMPORT_DEFAULTS,
    fields: ['name', 'slug', 'description', 'package'],
    mutation: useWorkspaceImportMutation,
    error: m.workspaces_import_error(),
    retry: false,
    payload: (values: ImportValues) => {
      // The loose object `Infer` has no shape; `isRecord` returns the JSON
      // the file brought.
      let pkg: JsonObject | null = null
      if (isRecord(values.package)) pkg = values.package
      return {
        name: values.name,
        slug: values.slug,
        description: values.description ?? null,
        package: pkg,
      }
    },
    onSuccess: (
      workspace: AdministratorWorkspaceShowResponse,
      _values,
      { client },
    ) =>
      workspaceSaved(
        client,
        m.workspaces_imported({ name: workspace.name }),
        close,
      ),
  })
  const [name, slug] = useWatch({
    control: form.control,
    name: ['name', 'slug'],
  })
  // The read file: what the footer describes. The content goes to the form.
  const [loaded, setLoaded] = React.useState<{
    readonly filename: string
    readonly hasPackage: boolean
  } | null>(null)

  async function readFile(file: File): Promise<void> {
    try {
      const content = parsePackage(await file.text())

      if (!content) {
        toast.error(m.workspaces_import_dialog_invalid_file(), {
          description:
            m.workspaces_import_dialog_content_not_environment_package(),
        })
        return
      }

      // The file identifier is already taken if the source is this same
      // installation, so it comes in with a suffix; the operator adjusts it if they want.
      // A package without `slug` suggested "-copia" (or "undefined-copia"): without a
      // source, the field stays empty for the operator to fill.
      let suggestedSlug = ''
      if (content.slug) suggestedSlug = `${content.slug}-copia`

      form.reset({
        name: content.name,
        slug: suggestedSlug,
        description: content.description,
        package: content.package,
      })
      setLoaded({ filename: file.name, hasPackage: content.package !== null })
    } catch {
      toast.error(m.workspaces_import_dialog_invalid_file(), {
        description: m.workspaces_import_dialog_could_not_read_json(),
      })
    }
  }

  return (
    <form
      className="contents"
      noValidate
      onSubmit={guardSubmit(onSubmit)}
    >
      <div className="grid flex-1 auto-rows-min gap-6">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="workspace-import-file">
              {m.workspaces_import_dialog_file()}
            </FieldLabel>
            <Input
              id="workspace-import-file"
              type="file"
              accept="application/json,.json"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void readFile(file)
              }}
            />
            <FieldDescription>
              {m.workspaces_import_dialog_json_package_generated_exporting_environment()}
            </FieldDescription>
          </Field>

          {loaded && (
            // The prefix makes each field `id` (`workspace-import-name`...).
            <FieldIdPrefixProvider value="workspace-import-">
              <AppField
                name="name"
                control={form.control}
              >
                <FieldText
                  slot="workspace-import-name"
                  label={m.common_name()}
                />
              </AppField>

              <AppField
                name="slug"
                control={form.control}
              >
                <FieldText
                  slot="workspace-import-slug"
                  label={m.workspaces_import_dialog_identifier()}
                  description={
                    <>
                      {m.workspaces_import_dialog_address()}{' '}
                      <code className="font-mono">/w/{slug}</code>
                    </>
                  }
                />
              </AppField>

              <FieldDescription>
                <UploadSimpleIcon className="mr-1 inline size-4" />
                {loaded.filename}{' '}
                {loaded.hasPackage && m.workspaces_import_dialog_content()}
                {!loaded.hasPackage &&
                  m.workspaces_import_dialog_no_tables_environment_born_empty()}
              </FieldDescription>
            </FieldIdPrefixProvider>
          )}
        </FieldGroup>
      </div>

      <WorkspaceDialogFooter
        closeRef={closeRef}
        isPending={isPending}
        disabled={isPending || !loaded || !name || !slug}
        testId="workspace-import-submit"
      >
        {m.common_import()}
      </WorkspaceDialogFooter>
    </form>
  )
}
