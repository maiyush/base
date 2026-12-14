import {
  CheckCircleIcon,
  PlugIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import React from 'react'

import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Separator } from '#/components/ui/separator'
import { Spinner } from '#/components/ui/spinner'
import type {
  SettingTestConnectionResult,
  SettingTestConnectionTarget,
} from '#/integrations/tanstack-query/mutations/setting'
import { useSettingTestConnectionMutation } from '#/integrations/tanstack-query/mutations/setting'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'

type TestConnectionButtonProps = {
  readonly target: SettingTestConnectionTarget
  readonly disabled?: boolean
}

/**
 * Checks the saved S3 or SMTP configuration. Without it the credential error
 * only showed on the first upload or e-mail that failed.
 */
export function TestConnectionButton({
  target,
  disabled,
}: TestConnectionButtonProps): React.JSX.Element {
  const [result, setResult] =
    React.useState<SettingTestConnectionResult | null>(null)
  const test = useSettingTestConnectionMutation({
    onSuccess: (data) => setResult(data),
    onError: (error) => {
      setResult(null)
      handleApiError(error, {
        context: m.feedback_test_connection_button_error_testing_connection(),
      })
    },
  })

  let resultVariant: 'success' | 'destructive' = 'destructive'
  if (result?.success) resultVariant = 'success'

  return (
    <>
      <Separator />
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || test.isPending}
            onClick={() => {
              setResult(null)
              test.mutate({ target })
            }}
          >
            {test.isPending && <Spinner data-icon="inline-start" />}
            {!test.isPending && <PlugIcon data-icon="inline-start" />}
            {m.settings_test_connection_button_test_connection()}
          </Button>
          <span className="text-muted-foreground text-xs">
            {m.settings_test_connection_button_uses_saved_settings_save_before()}
          </span>
        </div>
        {result && (
          <Alert
            role="status"
            variant={resultVariant}
          >
            {result.success && <CheckCircleIcon />}
            {!result.success && <WarningCircleIcon />}
            <AlertDescription className="text-current">
              {result.message}
            </AlertDescription>
          </Alert>
        )}
      </div>
    </>
  )
}
