import { zodResolver } from '@hookform/resolvers/zod'
import * as React from 'react'
import { useForm, useWatch } from 'react-hook-form'

import { FieldColor, FieldText } from '#/components/common/dynamic-table'
import { SubmitButton } from '#/components/common/submit-button'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import { FieldGroup } from '#/components/ui/field'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import { FieldIdPrefixProvider } from '#/integrations/react-hook-form/use-field-validation'
import { guardSubmit } from '#/lib/form-errors'
import { messages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type { Infer, Merge } from '@lowcodejs/shared'
import { WorkspaceFieldAddDropdownOptionValidator } from '@lowcodejs/shared'

/**
 * Kanban board list (column): it becomes a dropdown option, so the label is the
 * `WorkspaceFieldAddDropdownOptionValidator` one; the color is held as the
 * picker draws it.
 */
export const KanbanListFormValidator =
  WorkspaceFieldAddDropdownOptionValidator.shape.body
    .pick({ label: true })
    .extend({ color: FormSchema.text().optional() })

export type AddListValues = Infer<typeof KanbanListFormValidator>

type AddListProps = Merge<
  Omit<React.ComponentProps<typeof DialogTrigger>, 'form'>,
  {
    /** The list submit; the mutation still belongs to the view owner. */
    readonly onValid: (values: AddListValues) => void | Promise<void>
    readonly isSubmitting: boolean
  }
>

export const addListDefaultValues: AddListValues = {
  label: '',
  color: '#a3a3a3',
}

export function KanbanAddListDialog({
  onValid,
  ref,
  isSubmitting,
  ...rest
}: AddListProps): React.JSX.Element {
  return (
    <Dialog>
      <DialogTrigger
        {...rest}
        ref={ref}
      />
      <DialogContent
        data-slot="kanban-add-list-dialog"
        data-testid="kanban-add-list-dialog"
        className="max-w-md"
      >
        {/* Inner part mounted only when open: the form resets itself on close. */}
        <KanbanAddListForm
          onValid={onValid}
          isSubmitting={isSubmitting}
        />
      </DialogContent>
    </Dialog>
  )
}

function KanbanAddListForm({
  onValid,
  isSubmitting,
}: {
  readonly onValid: (values: AddListValues) => void | Promise<void>
  readonly isSubmitting: boolean
}): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const form = useForm<AddListValues>({
    resolver: zodResolver(KanbanListFormValidator, { error: messages.error }),
    defaultValues: addListDefaultValues,
    mode: 'onTouched',
  })

  async function handleValid(values: AddListValues): Promise<void> {
    // An error keeps the dialog open; the mutation toast is what reports it.
    await onValid(values)
    close()
  }

  const label = useWatch({ control: form.control, name: 'label' })

  return (
    <form onSubmit={guardSubmit(form.handleSubmit(handleValid))}>
      <DialogHeader>
        <DialogTitle>{m.views_kanban_add_list_dialog_add_list()}</DialogTitle>
        <DialogDescription>
          {m.views_kanban_add_list_dialog_create_new_column_kanban()}
        </DialogDescription>
      </DialogHeader>

      <div className="grid flex-1 auto-rows-min gap-6">
        {/* The prefix makes each field `id` (`kanban-add-list-label`). */}
        <FieldIdPrefixProvider value="kanban-add-list-">
          <FieldGroup>
            <AppField
              name="label"
              control={form.control}
            >
              <FieldText
                slot="kanban-add-list-label"
                label={m.common_name()}
                placeholder={m.views_kanban_add_list_dialog_e_g_review()}
              />
            </AppField>

            <AppField
              name="color"
              control={form.control}
            >
              <FieldColor label={m.views_kanban_add_list_dialog_color()} />
            </AppField>
          </FieldGroup>
        </FieldIdPrefixProvider>
      </div>

      <DialogFooter>
        <SubmitButton
          className="cursor-pointer"
          data-testid="kanban-add-list-btn"
          pending={isSubmitting}
          disabled={!label.trim()}
        >
          {m.common_add()}
        </SubmitButton>
        <DialogClose
          render={
            <Button
              ref={closeRef}
              type="button"
              variant="ghost"
              className="cursor-pointer"
            />
          }
        >
          {m.common_cancel()}
        </DialogClose>
      </DialogFooter>
    </form>
  )
}
