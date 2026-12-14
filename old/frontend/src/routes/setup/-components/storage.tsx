import { HardDriveIcon } from '@phosphor-icons/react'
import React from 'react'
import { useWatch } from 'react-hook-form'
import { toast } from 'sonner'

import { AuthSubmitButton } from '#/components/common/auth-shell'
import {
  FieldChoiceSwitch,
  FieldSecret,
  FieldText,
} from '#/components/common/dynamic-table'
import { FieldGroup } from '#/components/ui/field'
import { Separator } from '#/components/ui/separator'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { useSetupSubmitStorageMutation } from '#/integrations/tanstack-query/mutations/setting'
import { guardSubmit } from '#/lib/form-errors'
import { m } from '#/paraglide/messages.js'
import { SetupStepSubmitStorageValidator } from '@lowcodejs/shared'
import type { Infer, SetupStepSubmitStoragePayload } from '@lowcodejs/shared'

import { SetupStepCard, useSetupStepForm } from './setup-step'

type StorageValues = Infer<typeof SetupStepSubmitStorageValidator>

const DEFAULT_REGION = 'us-east-1'

const STORAGE_DEFAULTS: StorageValues = {
  STORAGE_DRIVER: 'local',
  STORAGE_ENDPOINT: '',
  STORAGE_REGION: DEFAULT_REGION,
  STORAGE_BUCKET: '',
  STORAGE_ACCESS_KEY: '',
  STORAGE_SECRET_KEY: '',
}

/** The show/hide label of an S3 key follows the state. */
function keyToggleLabel(subject: string): (show: boolean) => string {
  return (show) => {
    if (show) return m.kit_password_hide({ subject })
    return m.kit_password_show({ subject })
  }
}

export function SetupStoragePage(): React.JSX.Element {
  const { form, isPending, onSubmit } = useSetupStepForm({
    validator: SetupStepSubmitStorageValidator,
    defaults: STORAGE_DEFAULTS,
    fields: [
      'STORAGE_DRIVER',
      'STORAGE_ENDPOINT',
      'STORAGE_REGION',
      'STORAGE_BUCKET',
      'STORAGE_ACCESS_KEY',
      'STORAGE_SECRET_KEY',
    ],
    mutation: useSetupSubmitStorageMutation,
    error: m.setup_storage_error(),
    payload: (values: StorageValues): SetupStepSubmitStoragePayload => {
      if (values.STORAGE_DRIVER === 'local') return { STORAGE_DRIVER: 'local' }
      return {
        STORAGE_DRIVER: 's3',
        STORAGE_ENDPOINT: values.STORAGE_ENDPOINT,
        STORAGE_REGION: values.STORAGE_REGION || DEFAULT_REGION,
        STORAGE_BUCKET: values.STORAGE_BUCKET,
        STORAGE_ACCESS_KEY: values.STORAGE_ACCESS_KEY,
        STORAGE_SECRET_KEY: values.STORAGE_SECRET_KEY,
      }
    },
    // The validator stops the submit; the toast says what is missing.
    onInvalid: () => {
      toast.error(m.setup_storage_fill_all_required_s3_fields())
    },
  })
  const driver = useWatch({ control: form.control, name: 'STORAGE_DRIVER' })
  const isS3 = driver === 's3'

  return (
    <SetupStepCard
      icon={HardDriveIcon}
      title={m.setup_storage_storage()}
      description={m.setup_storage_configure_where_files_stored()}
      onSubmit={guardSubmit(onSubmit)}
    >
      <FieldGroup className="gap-4">
        <AppField
          name="STORAGE_DRIVER"
          control={form.control}
        >
          <FieldChoiceSwitch
            id="setup-storage-s3"
            label={m.setup_storage_enable_s3()}
            description={m.setup_storage_turns_remote_storage_through_s3()}
            on="s3"
            off="local"
          />
        </AppField>

        {isS3 && (
          <>
            <Separator />
            <FieldGroup className="gap-4">
              <AppField
                name="STORAGE_ENDPOINT"
                control={form.control}
              >
                <FieldText
                  slot="setup-storage-endpoint"
                  label={m.setup_storage_endpoint()}
                  description={m.setup_storage_s3_endpoint_url()}
                  placeholder="https://s3.amazonaws.com"
                  required
                />
              </AppField>

              <FieldGroup className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <AppField
                  name="STORAGE_REGION"
                  control={form.control}
                >
                  <FieldText
                    slot="setup-storage-region"
                    label={m.setup_storage_region()}
                    placeholder={DEFAULT_REGION}
                  />
                </AppField>

                <AppField
                  name="STORAGE_BUCKET"
                  control={form.control}
                >
                  <FieldText
                    slot="setup-storage-bucket"
                    label={m.setup_storage_bucket()}
                    placeholder="my-bucket"
                    required
                  />
                </AppField>
              </FieldGroup>

              <AppField
                name="STORAGE_ACCESS_KEY"
                control={form.control}
              >
                <FieldSecret
                  label={m.setup_storage_access_key()}
                  placeholder="AKIAIOSFODNN7EXAMPLE"
                  toggleLabel={keyToggleLabel('access key')}
                  required
                />
              </AppField>

              <AppField
                name="STORAGE_SECRET_KEY"
                control={form.control}
              >
                <FieldSecret
                  label={m.setup_storage_secret_key()}
                  placeholder="wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"
                  toggleLabel={keyToggleLabel('secret key')}
                  required
                />
              </AppField>
            </FieldGroup>
          </>
        )}

        <AuthSubmitButton isPending={isPending}>
          {m.common_save_and_continue()}
        </AuthSubmitButton>
      </FieldGroup>
    </SetupStepCard>
  )
}
