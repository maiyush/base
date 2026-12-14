import { useQuery, useQueryClient } from '@tanstack/react-query'
import React from 'react'
import { useWatch } from 'react-hook-form'

import { FieldText } from '#/components/common/dynamic-table'
import type { DialogTrigger } from '#/components/ui/dialog'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import type { SelectItemData } from '#/components/ui/select'
import { useMutationForm } from '#/hooks/use-mutation-form'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { AppField } from '#/integrations/react-hook-form/app-field'
import {
  FieldIdPrefixProvider,
  useFieldValidation,
} from '#/integrations/react-hook-form/use-field-validation'
import { HTTPStatus } from '#/integrations/tanstack-query/http'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useWorkspaceCreateMutation } from '#/integrations/tanstack-query/mutations/workspace'
import { workspacesQueryOptions } from '#/integrations/tanstack-query/queries/workspace'
import { slugify } from '#/lib/field-slug'
import { guardSubmit } from '#/lib/form-errors'
import { workspaceFormMessages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import { AdministratorWorkspaceCreateValidator } from '@lowcodejs/shared'
import type {
  AdministratorWorkspaceCreatePayload,
  AdministratorWorkspaceShowResponse,
  Infer,
} from '@lowcodejs/shared'

import {
  WorkspaceDialog,
  WorkspaceDialogFooter,
  workspaceSaved,
} from './workspace-dialog'

// The Select wrapper normalizes the cleared value to `''` (`ui/select.tsx`), so
// an item with `value=""` would be confused with "no selection" — each choice has
// its own value. In the form, empty is a missing `cloneFrom`, the backend
// contract; the sentinel only exists in the Select.
const EMPTY_SOURCE = '__empty__'

type CreateValues = Infer<typeof AdministratorWorkspaceCreateValidator>

const CREATE_DEFAULTS: CreateValues = {
  name: '',
  slug: '',
  description: '',
}

/** Workspace creation. */
export function WorkspaceCreateDialog(
  props: React.ComponentProps<typeof DialogTrigger>,
): React.JSX.Element {
  return (
    <WorkspaceDialog
      {...props}
      title={m.workspaces_create_dialog_new_environment()}
      description={m.workspaces_create_dialog_creates_isolated_environment_own_database()}
      body={<WorkspaceCreateForm />}
    />
  )
}

/**
 * Content in an inner component: Base UI only mounts `DialogContent` when
 * open, so the form initializes itself and resets on close, with no
 * effect keyed on `open`.
 */
function WorkspaceCreateForm(): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const queryClient = useQueryClient()
  // Double click on Criar: `guardSubmit` holds the second submit while the
  // first one (resolver + POST) has not finished.
  const { form, isPending, onSubmit } = useMutationForm({
    validator: AdministratorWorkspaceCreateValidator,
    messages: workspaceFormMessages,
    defaults: CREATE_DEFAULTS,
    fields: ['name', 'slug', 'description', 'cloneFrom'],
    mutation: useWorkspaceCreateMutation,
    error: m.workspaces_create_error(),
    retry: false,
    payload: (values) => {
      const payload: AdministratorWorkspaceCreatePayload = {
        name: values.name,
        slug: values.slug,
        description: values.description ?? null,
      }
      // Missing `cloneFrom` = empty workspace. The field only goes in when a template is
      // picked, and then it is always a workspace id.
      if (values.cloneFrom) payload.cloneFrom = values.cloneFrom
      return payload
    },
    onSuccess: (
      workspace: AdministratorWorkspaceShowResponse,
      _values,
      { client },
    ) =>
      workspaceSaved(
        client,
        m.workspaces_created({ name: workspace.name }),
        close,
      ),
    handleError(error, target) {
      // A 5xx mid-creation (for example the structure clone, or the
      // proxy cutting the long request) may have left the workspace created
      // on the server: without refreshing the list it only showed after an F5, and
      // retrying gave "ja existe".
      void invalidateResources(queryClient, [['workspaceLists']])
      // The 409 is always the identifier in use.
      if (error.status !== HTTPStatus.CONFLICT) return false
      target.setError('slug', { type: 'server', message: error.message })
      return true
    },
  })
  const slug = useWatch({ control: form.control, name: 'slug' })

  const { data: workspaces } = useQuery(workspacesQueryOptions())

  // The installation left here: it became the default workspace, which already shows on the
  // list. Keeping the option would point to a plan with no structure to copy.
  const templateItems = [
    { value: EMPTY_SOURCE, label: m.workspaces_template_empty() },
    ...(workspaces ?? []).map((workspace) => ({
      value: workspace._id,
      label: m.workspaces_template_copy_of({ name: workspace.name }),
    })),
  ]

  return (
    <form
      className="contents"
      noValidate
      onSubmit={guardSubmit(onSubmit)}
    >
      <div className="grid flex-1 auto-rows-min gap-6">
        {/* The prefix makes each field `id` (`workspace-name`...). */}
        <FieldIdPrefixProvider value="workspace-">
          <FieldGroup>
            <AppField
              name="name"
              control={form.control}
            >
              <FieldText
                slot="workspace-name"
                label={m.common_name()}
                placeholder={m.workspaces_create_dialog_e_g_headquarters()}
                required
                // The identifier names the database and prefixes the files, and
                // cannot change later. Suggesting it from the name avoids the common
                // case of typing something the validation rejects.
                onChangeTransform={(value) => {
                  form.setValue('slug', slugify(value))
                  form.clearErrors('slug')
                  return value
                }}
              />
            </AppField>

            <AppField
              name="slug"
              control={form.control}
            >
              <FieldText
                slot="workspace-slug"
                label={m.workspaces_create_dialog_identifier()}
                placeholder="acme-corp"
                required
                description={
                  <>
                    {m.workspaces_create_dialog_used_url_database_name_cannot()}
                    {slug && (
                      <>
                        {' '}
                        {m.workspaces_create_dialog_address()}{' '}
                        <code className="font-mono">/w/{slug}</code>
                      </>
                    )}
                  </>
                }
              />
            </AppField>

            <AppField
              name="description"
              control={form.control}
            >
              <FieldText
                slot="workspace-description"
                label={m.common_description()}
                placeholder={m.common_optional()}
              />
            </AppField>

            <AppField
              name="cloneFrom"
              control={form.control}
            >
              <FieldWorkspaceTemplate items={templateItems} />
            </AppField>
          </FieldGroup>
        </FieldIdPrefixProvider>
      </div>

      <WorkspaceDialogFooter
        closeRef={closeRef}
        isPending={isPending}
        disabled={isPending}
        testId="workspace-create-submit"
      >
        {m.common_create()}
      </WorkspaceDialogFooter>
    </form>
  )
}

/** The mould of the new workspace: empty, or a copy of another's structure. */
function FieldWorkspaceTemplate({
  items,
}: {
  readonly items: ReadonlyArray<SelectItemData>
}): React.JSX.Element {
  const { field } = useFieldValidation<string | undefined>(
    'FieldWorkspaceTemplate',
  )
  return (
    <Field>
      <FieldLabel htmlFor="workspace-template">
        {m.workspaces_create_dialog_start()}
      </FieldLabel>
      <Select
        items={items}
        value={field.value ?? EMPTY_SOURCE}
        onValueChange={(value) => {
          let next: string | undefined
          if (value && value !== EMPTY_SOURCE) next = value
          field.onChange(next)
        }}
      >
        <SelectTrigger
          id="workspace-template"
          data-testid="workspace-template-select"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent />
      </Select>
      <FieldDescription>
        {m.workspaces_create_dialog_copies_tables_fields_relationships_menus()}
      </FieldDescription>
    </Field>
  )
}
