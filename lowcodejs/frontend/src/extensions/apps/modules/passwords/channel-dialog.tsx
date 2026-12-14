import { zodResolver } from '@hookform/resolvers/zod'
import { LockIcon } from '@phosphor-icons/react'
import React from 'react'
import { useForm } from 'react-hook-form'

import {
  FieldBooleanSwitch,
  FieldText,
  FieldTextarea,
} from '#/components/common/dynamic-table'
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import {
  FieldIdPrefixProvider,
  useFieldValidation,
} from '#/integrations/react-hook-form/use-field-validation'
import {
  usePasswordChannelCreateMutation,
  usePasswordChannelUpdateMutation,
} from '#/integrations/tanstack-query/mutations/extensions/apps'
import { detached } from '#/lib/detached'
import { populatedRef, refId } from '#/lib/populated-ref'
import { messages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import { PasswordsSchemas, z } from '@lowcodejs/shared'
import type { Merge, UserRef } from '@lowcodejs/shared'

import {
  FormDialog,
  FormDialogFooter,
  useFormDialogSubmit,
} from './form-dialog'
import { MemberMultiSelect } from './member-multi-select'
import type { ChannelFormValues, PasswordChannel } from './passwords-types'
import { channelPayload, invalidatePasswords } from './passwords-types'

type ChannelDialogProps = Merge<
  Omit<React.ComponentProps<typeof FormDialog>, 'children'>,
  {
    channel?: PasswordChannel | null
  }
>

const channelBody = PasswordsSchemas.createChannel()

/**
 * The channel dialog; the body is `PasswordsChannelCreateValidator` /
 * `PasswordsChannelUpdateValidator`. The screen holds every field (no API
 * default) and the description as typed (`''` when blank).
 */
export const PasswordChannelFormValidator = z.object({
  name: channelBody.name,
  description: channelBody.description.unwrap().unwrap(),
  private: channelBody.private.removeDefault(),
  members: channelBody.members.removeDefault(),
})

const CHANNEL_FIELDS = [
  'name',
  'description',
  'private',
  'members',
] as const satisfies ReadonlyArray<keyof ChannelFormValues>

function initialValues(channel?: PasswordChannel | null): ChannelFormValues {
  if (!channel) {
    return { name: '', description: '', private: true, members: [] }
  }
  return {
    name: channel.name,
    description: channel.description ?? '',
    private: channel.private,
    members: channel.members.map(refId),
  }
}

export function ChannelDialog({
  channel,
  ...rest
}: ChannelDialogProps): React.JSX.Element {
  return (
    <FormDialog {...rest}>
      <ChannelDialogForm channel={channel} />
    </FormDialog>
  )
}

function ChannelDialogForm({
  channel,
}: {
  channel?: PasswordChannel | null
}): React.JSX.Element {
  const isEdit = Boolean(channel)
  const form = useForm<
    z.input<typeof PasswordChannelFormValidator>,
    unknown,
    ChannelFormValues
  >({
    resolver: zodResolver(PasswordChannelFormValidator, {
      error: messages.error,
    }),
    defaultValues: initialValues(channel),
    mode: 'onTouched',
  })
  const { closeRef, callbacks } = useFormDialogSubmit(form, CHANNEL_FIELDS)

  const createMutation = usePasswordChannelCreateMutation({
    onSuccess: invalidatePasswords,
  })
  const updateMutation = usePasswordChannelUpdateMutation({
    onSuccess: invalidatePasswords,
  })
  const pending = createMutation.isPending || updateMutation.isPending

  // Already saved members (objects with name/email) to seed the multi-select.
  const initialMembers: Array<UserRef> = (channel?.members ?? []).flatMap(
    (member) => {
      const user = populatedRef(member)
      if (!user) return []
      return [user]
    },
  )

  function onValid(values: ChannelFormValues): void {
    if (channel) {
      updateMutation.mutate(
        { channelId: channel._id, body: channelPayload(values) },
        callbacks(
          m.queue_passwords_channel_updated(),
          m.queue_passwords_channel_update_error(),
        ),
      )
      return
    }

    createMutation.mutate(
      { body: channelPayload(values) },
      callbacks(
        m.queue_passwords_channel_created(),
        m.queue_passwords_channel_create_error(),
      ),
    )
  }

  let submitLabel: string = m.queue_passwords_create_channel()
  if (isEdit) submitLabel = m.common_save()

  return (
    <form onSubmit={detached(form.handleSubmit(onValid))}>
      <DialogHeader>
        <DialogTitle>
          {isEdit && m.queue_channel_dialog_edit_channel()}
          {!isEdit && m.queue_channel_dialog_new_channel()}
        </DialogTitle>
        <DialogDescription>
          {m.queue_channel_dialog_channels_group_passwords_control_who()}
        </DialogDescription>
      </DialogHeader>

      <div className="grid flex-1 auto-rows-min gap-6">
        {/* The prefix makes each field `id` (`channel-name`...). */}
        <FieldIdPrefixProvider value="channel-">
          <FieldGroup>
            <AppField
              name="name"
              control={form.control}
            >
              <FieldText
                label={m.common_name()}
                placeholder={m.queue_channel_dialog_e_g_infrastructure()}
                testId="channel-name-input"
              />
            </AppField>

            <AppField
              name="description"
              control={form.control}
            >
              <FieldTextarea
                label={m.common_description()}
                placeholder={m.common_optional()}
                rows={2}
                testId="channel-description-input"
              />
            </AppField>

            <AppField
              name="private"
              control={form.control}
            >
              <FieldBooleanSwitch
                label={
                  <span className="flex items-center gap-2">
                    <LockIcon className="size-4" />
                    {m.queue_channel_dialog_private_channel()}
                  </span>
                }
                description={m.queue_channel_dialog_private_only_members_see_public()}
              />
            </AppField>

            <AppField
              name="members"
              control={form.control}
            >
              <ChannelMembersInput initialUsers={initialMembers} />
            </AppField>
          </FieldGroup>
        </FieldIdPrefixProvider>
      </div>

      <FormDialogFooter
        closeRef={closeRef}
        pending={pending}
        submitLabel={submitLabel}
      />
    </form>
  )
}

/** Who can see and edit the channel's passwords, besides the owner. */
function ChannelMembersInput({
  initialUsers,
}: {
  readonly initialUsers: Array<UserRef>
}): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<Array<string>>(
    'ChannelMembersInput',
  )
  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor={field.name}>
        {m.queue_channel_dialog_members()}
      </FieldLabel>
      <MemberMultiSelect
        id={field.name}
        value={field.value}
        onChange={field.onChange}
        initialUsers={initialUsers}
        placeholder={m.queue_channel_dialog_add_members()}
      />
      <FieldDescription>
        {m.queue_channel_dialog_members_view_edit_channel_passwords()}
      </FieldDescription>
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
