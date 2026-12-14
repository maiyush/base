import { UploadIcon } from '@phosphor-icons/react'
import React from 'react'
import { useWatch } from 'react-hook-form'

import { AuthSubmitButton } from '#/components/common/auth-shell'
import { FieldNumber, FieldText } from '#/components/common/dynamic-table'
import { FieldGroup } from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { useSetupSubmitUploadMutation } from '#/integrations/tanstack-query/mutations/setting'
import { formatFileSize } from '#/lib/br-number'
import { guardSubmit } from '#/lib/form-errors'
import { m } from '#/paraglide/messages.js'
import type { Infer } from '@lowcodejs/shared'
import { SetupStepSubmitUploadValidator } from '@lowcodejs/shared'

import { SetupStepCard, useSetupStepForm } from './setup-step'

type UploadValues = Infer<typeof SetupStepSubmitUploadValidator>

const UPLOAD_DEFAULTS: UploadValues = {
  FILE_UPLOAD_MAX_SIZE: 10485760,
  FILE_UPLOAD_ACCEPTED: 'jpg;jpeg;png;pdf',
  FILE_UPLOAD_MAX_FILES_PER_UPLOAD: 10,
}

export function SetupUploadPage(): React.JSX.Element {
  const { form, isPending, onSubmit } = useSetupStepForm({
    validator: SetupStepSubmitUploadValidator,
    defaults: UPLOAD_DEFAULTS,
    fields: [
      'FILE_UPLOAD_MAX_SIZE',
      'FILE_UPLOAD_ACCEPTED',
      'FILE_UPLOAD_MAX_FILES_PER_UPLOAD',
    ],
    mutation: useSetupSubmitUploadMutation,
    error: m.setup_upload_error(),
    payload: (values: UploadValues) => values,
  })
  const maxSize = useWatch({
    control: form.control,
    name: 'FILE_UPLOAD_MAX_SIZE',
  })

  // Base UI numeric field: the value already comes out as `number | null`. The `null` of the
  // erased field goes to the form as it is, and the validator `min(1)`
  // rejects it; with `Number('')` it became 0 and the setup saved a cap of 0.
  return (
    <SetupStepCard
      icon={UploadIcon}
      title={m.setup_upload_upload_settings()}
      description={m.setup_upload_set_file_upload_limits()}
      onSubmit={guardSubmit(onSubmit)}
    >
      <FieldGroup className="gap-4">
        <FieldGroup className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <AppField
            name="FILE_UPLOAD_MAX_SIZE"
            control={form.control}
          >
            <FieldNumber
              label={m.setup_upload_maximum_file_size()}
              description={m.setup_upload_bytes({
                value: formatFileSize(maxSize ?? 0),
              })}
              min={1}
              format={{ useGrouping: false }}
            />
          </AppField>

          <AppField
            name="FILE_UPLOAD_MAX_FILES_PER_UPLOAD"
            control={form.control}
          >
            <FieldNumber
              label={m.setup_upload_maximum_files_per_upload()}
              description={m.setup_upload_maximum_simultaneous_amount()}
              min={1}
              format={{ useGrouping: false }}
            />
          </AppField>
        </FieldGroup>

        <AppField
          name="FILE_UPLOAD_ACCEPTED"
          control={form.control}
        >
          <FieldText
            slot="setup-file-upload-accepted"
            label={m.setup_upload_accepted_extensions()}
            description={m.setup_upload_separated_semicolons_e_g_jpg()}
            placeholder="jpg;jpeg;png;pdf"
            required
          />
        </AppField>

        <AuthSubmitButton isPending={isPending}>
          {m.common_save_and_continue()}
        </AuthSubmitButton>
      </FieldGroup>
    </SetupStepCard>
  )
}
