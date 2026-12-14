import { zodResolver } from '@hookform/resolvers/zod'
import * as React from 'react'
import { useForm, useWatch } from 'react-hook-form'

import {
  FieldSelect,
  FieldText,
  FieldTextarea,
} from '#/components/common/dynamic-table'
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
} from '#/components/ui/dialog'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import {
  FieldIdPrefixProvider,
  useFieldValidation,
} from '#/integrations/react-hook-form/use-field-validation'
import { cn } from '#/lib/cn'
import { detached } from '#/lib/detached'
import type { DialogHandle } from '#/lib/dialog-handle'
import { messages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type { Infer, Merge } from '@lowcodejs/shared'
import { objectId, requiredText, z } from '@lowcodejs/shared'

import { ForumUserMultiSelect } from './forum-user-multi-select'

/**
 * Forum channel of a table: the channel is a table record, so there is no API
 * body of its own; this is the screen shape. The empty description comes out
 * `''` (the forum `description.trim()` broke on `null`).
 */
export const ForumChannelFormValidator = z.object({
  label: requiredText(),
  description: FormSchema.text(2048),
  privacy: z.enum(['publico', 'privado']),
  members: z.array(objectId()),
})

export type ForumChannelValues = Infer<typeof ForumChannelFormValidator>

export const forumChannelDefaultValues: ForumChannelValues = {
  label: '',
  description: '',
  privacy: 'publico',
  members: [],
}

/** The channel privacy values, the same as the validator `z.enum`. */
export const CHANNEL_PRIVACY_VALUES = ['publico', 'privado'] as const

const CHANNEL_PRIVACY_OPTIONS = [
  {
    get label(): string {
      return m.tables_binding_public()
    },
    value: CHANNEL_PRIVACY_VALUES[0],
  },
  {
    get label(): string {
      return m.views_forum_channel_private()
    },
    value: CHANNEL_PRIVACY_VALUES[1],
  },
] as const

/**
 * Create and edit channel were two identical files except for the title, the
 * description and the button label. A `mode` solves all three.
 */
const COPY_BY_MODE = {
  create: {
    get title(): string {
      return m.views_forum_channel_new_title()
    },
    get description(): string {
      return m.views_forum_channel_new_description()
    },
    get submit(): string {
      return m.common_create()
    },
  },
  edit: {
    get title(): string {
      return m.views_forum_channel_edit_title()
    },
    get description(): string {
      return m.views_forum_channel_edit_description()
    },
    get submit(): string {
      return m.common_save()
    },
  },
} as const

type ForumChannelContentProps = {
  readonly mode: keyof typeof COPY_BY_MODE
  /** Initial values; in `edit` mode they come from the chosen channel. */
  readonly defaultValues: ForumChannelValues
  /** The channel submit; the mutation still belongs to the view owner. */
  readonly onValid: (values: ForumChannelValues) => void | Promise<void>
  readonly isPending: boolean
  readonly requiresMembers: boolean
  readonly requiresPrivacy: boolean
}

type ForumChannelDialogProps = Merge<
  ForumChannelContentProps,
  {
    /**
     * Who opens it: the sidebar "+" and the channel menu "Editar" are not
     * triggers of this Dialog. With a handle there is no hidden button in the tree
     * (see `lib/dialog-handle`).
     */
    readonly handle: DialogHandle
  }
>

export function ForumChannelDialog({
  handle,
  mode,
  defaultValues,
  onValid,
  isPending,
  requiresMembers,
  requiresPrivacy,
}: ForumChannelDialogProps): React.JSX.Element {
  return (
    <Dialog
      modal={false}
      handle={handle}
    >
      <DialogContent
        className="sm:max-w-md"
        data-slot={`forum-${mode}-channel-dialog`}
        data-testid={`forum-${mode}-channel-dialog`}
      >
        {/* Inner part mounted only when open: the form resets itself on close. */}
        <ForumChannelForm
          mode={mode}
          defaultValues={defaultValues}
          onValid={onValid}
          isPending={isPending}
          requiresMembers={requiresMembers}
          requiresPrivacy={requiresPrivacy}
        />
      </DialogContent>
    </Dialog>
  )
}

function ForumChannelForm({
  mode,
  defaultValues,
  onValid,
  isPending,
  requiresMembers,
  requiresPrivacy,
}: ForumChannelContentProps): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const form = useForm<ForumChannelValues>({
    resolver: zodResolver(ForumChannelFormValidator, { error: messages.error }),
    defaultValues,
    mode: 'onTouched',
  })

  async function handleValid(values: ForumChannelValues): Promise<void> {
    // An error keeps the dialog open; the mutation toast is what reports it. The
    // catch holds the rejection: handleSubmit rethrew it and it escaped the
    // form onSubmit as an unhandled error (VIEW-FORUM-01).
    try {
      await onValid(values)
    } catch {
      return
    }
    close()
  }

  const copy = COPY_BY_MODE[mode]
  const label = useWatch({ control: form.control, name: 'label' })
  const privacy = useWatch({ control: form.control, name: 'privacy' })
  const shouldShowMembers =
    requiresMembers && (!requiresPrivacy || privacy === 'privado')

  return (
    <form onSubmit={detached(form.handleSubmit(handleValid))}>
      <DialogHeader>
        <DialogTitle>{copy.title}</DialogTitle>
        <DialogDescription>{copy.description}</DialogDescription>
      </DialogHeader>

      <div className="grid flex-1 auto-rows-min gap-6">
        <FieldGroup>
          {/* The prefix makes each field `id` (`forum-channel-label`...). */}
          <FieldIdPrefixProvider value="forum-channel-">
            <AppField
              name="label"
              control={form.control}
            >
              <FieldText
                slot="forum-channel-label"
                label={m.common_name()}
                placeholder={m.views_forum_channel_dialog_channel_name()}
              />
            </AppField>

            <AppField
              name="description"
              control={form.control}
            >
              <FieldTextarea
                label={m.common_description()}
                placeholder={m.views_forum_channel_dialog_description_optional()}
                testId="forum-channel-description"
                className="min-h-24"
              />
            </AppField>

            {(requiresPrivacy || shouldShowMembers) && (
              <div className="flex flex-col gap-2 sm:flex-row">
                {requiresPrivacy && (
                  <div
                    className={cn(
                      shouldShowMembers && 'sm:basis-1/4 sm:grow-0 sm:shrink-0',
                      !shouldShowMembers && 'w-full',
                    )}
                  >
                    <AppField
                      name="privacy"
                      control={form.control}
                    >
                      <FieldSelect
                        slot="forum-channel-privacy"
                        label={m.views_forum_channel_dialog_privacy()}
                        placeholder={m.views_forum_channel_dialog_channel_privacy()}
                        items={CHANNEL_PRIVACY_OPTIONS}
                        onValueChange={(value) => {
                          if (value !== 'privado') form.setValue('members', [])
                        }}
                      />
                    </AppField>
                  </div>
                )}
                {shouldShowMembers && (
                  <div className="sm:basis-3/4 sm:grow-0 sm:shrink-0">
                    <AppField
                      name="members"
                      control={form.control}
                    >
                      <FieldForumMembers disabled={isPending} />
                    </AppField>
                  </div>
                )}
              </div>
            )}
          </FieldIdPrefixProvider>
        </FieldGroup>
      </div>

      <DialogFooter className="mt-3">
        <SubmitButton
          pending={isPending}
          disabled={!label.trim()}
        >
          <span>{copy.submit}</span>
        </SubmitButton>
        <DialogClose
          render={
            <Button
              ref={closeRef}
              type="button"
              variant="outline"
            />
          }
        >
          {m.common_cancel()}
        </DialogClose>
      </DialogFooter>
    </form>
  )
}

/** The members of a private channel. */
function FieldForumMembers({
  disabled,
}: {
  readonly disabled: boolean
}): React.JSX.Element {
  const { field, isInvalid, errors } =
    useFieldValidation<Array<string>>('FieldForumMembers')
  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor={field.name}>
        {m.views_forum_channel_dialog_members()}
      </FieldLabel>
      <ForumUserMultiSelect
        id={field.name}
        value={field.value}
        onChange={field.onChange}
        disabled={disabled}
        placeholder={m.views_forum_channel_dialog_select_members()}
      />
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
