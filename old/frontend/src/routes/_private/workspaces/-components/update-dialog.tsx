import React from 'react'
import { useWatch } from 'react-hook-form'

import { FieldText } from '#/components/common/dynamic-table'
import type { DialogTrigger } from '#/components/ui/dialog'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldTitle,
} from '#/components/ui/field'
import { useMutationForm } from '#/hooks/use-mutation-form'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FieldIdPrefixProvider } from '#/integrations/react-hook-form/use-field-validation'
import { useWorkspaceUpdateMutation } from '#/integrations/tanstack-query/mutations/workspace'
import type { DialogHandle } from '#/lib/dialog-handle'
import { guardSubmit } from '#/lib/form-errors'
import { workspaceFormMessages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorWorkspaceShowResponse,
  Infer,
  Merge,
} from '@lowcodejs/shared'
import { workspaceUpdateBody, z } from '@lowcodejs/shared'

import {
  WorkspaceDialog,
  WorkspaceDialogFooter,
  workspaceSaved,
} from './workspace-dialog'

type WorkspaceUpdateDialogProps = Merge<
  React.ComponentProps<typeof DialogTrigger>,
  {
    readonly workspace: AdministratorWorkspaceShowResponse
    /** Opens without a trigger in the tree (e.g. a menu item); no empty `DialogTrigger`. */
    readonly handle?: DialogHandle
  }
>

/**
 * Workspace edit. Only name and description: the identifier names the database and
 * prefixes the already saved files, so changing it would orphan everything; the backend
 * does not even accept the field.
 */
export function WorkspaceUpdateDialog({
  workspace,
  ...rest
}: WorkspaceUpdateDialogProps): React.JSX.Element {
  return (
    <WorkspaceDialog
      {...rest}
      title={m.workspaces_update_dialog_edit_environment()}
      description={m.workspaces_update_dialog_changes_name_description({
        name: workspace.name,
      })}
      body={<WorkspaceUpdateForm workspace={workspace} />}
    />
  )
}

/**
 * The edit dialog body (`workspaceUpdateBody`); the API reads it inside
 * `AdministratorWorkspaceUpdateValidator`, along with the route `_id`. No `slug`:
 * renaming would change the database and orphan the files.
 */
export const WorkspaceUpdateFormValidator = z.object(workspaceUpdateBody())

type UpdateValues = Infer<typeof WorkspaceUpdateFormValidator>

function WorkspaceUpdateForm({
  workspace,
}: {
  readonly workspace: AdministratorWorkspaceShowResponse
}): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const { form, isPending, onSubmit } = useMutationForm({
    validator: WorkspaceUpdateFormValidator,
    messages: workspaceFormMessages,
    defaults: {
      name: workspace.name,
      description: workspace.description ?? '',
    },
    fields: ['name', 'description'],
    mutation: useWorkspaceUpdateMutation,
    error: m.workspaces_update_error(),
    retry: false,
    payload: (values: UpdateValues) => ({
      _id: workspace._id,
      name: values.name,
      description: values.description ?? null,
    }),
    onSuccess: (
      updated: AdministratorWorkspaceShowResponse,
      _values,
      { client },
    ) =>
      workspaceSaved(
        client,
        m.workspaces_updated({ name: updated.name }),
        close,
      ),
  })
  const name = useWatch({ control: form.control, name: 'name' })

  return (
    <form
      className="contents"
      noValidate
      onSubmit={guardSubmit(onSubmit)}
    >
      <div className="grid flex-1 auto-rows-min gap-6">
        {/* The prefix makes each field `id` (`workspace-update-name`...). */}
        <FieldIdPrefixProvider value="workspace-update-">
          <FieldGroup>
            <AppField
              name="name"
              control={form.control}
            >
              <FieldText
                slot="workspace-update-name"
                label={m.common_name()}
              />
            </AppField>

            {/* The same order as Novo ambiente: name, identifier, description. */}
            {/* Locked: read-only text, not a disabled Input that
              looks editable and leaves the Tab order. */}
            <Field>
              <FieldTitle id="workspace-update-slug-label">
                {m.workspaces_update_dialog_identifier()}
              </FieldTitle>
              <code
                data-testid="workspace-update-slug"
                aria-labelledby="workspace-update-slug-label"
                aria-describedby="workspace-update-slug-description"
                className="w-fit max-w-full break-all rounded-md bg-muted px-2 py-1 font-mono text-sm"
              >
                {workspace.slug}
              </code>
              <FieldDescription id="workspace-update-slug-description">
                {m.workspaces_update_dialog_cannot_changed_names_database_prefixes()}
              </FieldDescription>
            </Field>

            <AppField
              name="description"
              control={form.control}
            >
              <FieldText
                slot="workspace-update-description"
                label={m.common_description()}
                placeholder={m.common_optional()}
              />
            </AppField>
          </FieldGroup>
        </FieldIdPrefixProvider>
      </div>

      <WorkspaceDialogFooter
        closeRef={closeRef}
        isPending={isPending}
        disabled={isPending || !name}
        testId="workspace-update-submit"
      >
        {m.common_save()}
      </WorkspaceDialogFooter>
    </form>
  )
}
