import { ImageIcon } from '@phosphor-icons/react'
import React, { useState } from 'react'

import { AuthSubmitButton } from '#/components/common/auth-shell'
import { FileUploadWithStorage } from '#/components/common/multi-file-upload'
import { Field, FieldGroup, FieldTitle } from '#/components/ui/field'
import { useSetupSubmitLogosMutation } from '#/integrations/tanstack-query/mutations/setting'
import { guardSubmit } from '#/lib/form-errors'
import { m } from '#/paraglide/messages.js'
import { SetupStepSubmitLogosValidator } from '@lowcodejs/shared'
import type { Infer, WorkspaceFileShowResponse } from '@lowcodejs/shared'

import { SetupStepCard, useSetupStepForm } from './setup-step'

type LogosValues = Infer<typeof SetupStepSubmitLogosValidator>

const LOGOS_DEFAULTS: LogosValues = {
  LOGO_SMALL_URL: null,
  LOGO_LARGE_URL: null,
}

export function SetupLogosPage(): React.JSX.Element {
  const { form, isPending, onSubmit } = useSetupStepForm({
    validator: SetupStepSubmitLogosValidator,
    defaults: LOGOS_DEFAULTS,
    fields: ['LOGO_SMALL_URL', 'LOGO_LARGE_URL'],
    mutation: useSetupSubmitLogosMutation,
    error: m.setup_logos_error(),
    payload: (values: LogosValues) => values,
  })
  // The `File`s are the picker state, not a form field: what travels
  // is the URL the upload returns, written to the form by `onStorageChange`.
  const [logoSmallFiles, setLogoSmallFiles] = useState<Array<File>>([])
  const [logoLargeFiles, setLogoLargeFiles] = useState<Array<File>>([])

  return (
    <SetupStepCard
      icon={ImageIcon}
      title={m.setup_logos_logos()}
      description={m.setup_logos_configure_platform_logos_optional_done()}
      onSubmit={guardSubmit(onSubmit)}
    >
      <FieldGroup className="gap-4">
        <FieldGroup className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field>
            <FieldTitle>{m.setup_logos_small_logo()}</FieldTitle>
            <FileUploadWithStorage
              value={logoSmallFiles}
              onValueChange={setLogoSmallFiles}
              onStorageChange={(storages: Array<WorkspaceFileShowResponse>) => {
                if (storages[0]?.url) {
                  form.setValue('LOGO_SMALL_URL', storages[0].url)
                }
              }}
              accept="image/*"
              maxFiles={1}
              maxSize={4 * 1024 * 1024}
              placeholder={m.setup_logos_drag_select_small_logo()}
              shouldDeleteFromStorage={false}
              staticName="logo-small"
            />
          </Field>

          <Field>
            <FieldTitle>{m.setup_logos_large_logo()}</FieldTitle>
            <FileUploadWithStorage
              value={logoLargeFiles}
              onValueChange={setLogoLargeFiles}
              onStorageChange={(storages: Array<WorkspaceFileShowResponse>) => {
                if (storages[0]?.url) {
                  form.setValue('LOGO_LARGE_URL', storages[0].url)
                }
              }}
              accept="image/*"
              maxFiles={1}
              maxSize={4 * 1024 * 1024}
              placeholder={m.setup_logos_drag_select_large_logo()}
              shouldDeleteFromStorage={false}
              staticName="logo-large"
            />
          </Field>
        </FieldGroup>

        <AuthSubmitButton isPending={isPending}>
          {m.common_save_and_continue()}
        </AuthSubmitButton>
      </FieldGroup>
    </SetupStepCard>
  )
}
