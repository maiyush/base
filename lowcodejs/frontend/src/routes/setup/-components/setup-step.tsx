import type { QueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import type React from 'react'
import type { FieldValues } from 'react-hook-form'
import { toast } from 'sonner'

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { useMutationForm } from '#/hooks/use-mutation-form'
import type {
  MutationForm,
  UseMutationFormOptions,
} from '#/hooks/use-mutation-form'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { clearSetupSecret } from '#/lib/setup-secret'
import { SETUP_STEP_LINKS } from '#/lib/setup-step-links'
import { m } from '#/paraglide/messages.js'
import type { Merge, SetupStepStatusResponse } from '@lowcodejs/shared'

/**
 * The shell of every step: the borderless card, the title with icon, the description
 * and the `<form>`. The fields and the submit button are the `children`.
 */
export function SetupStepCard({
  icon: Icon,
  title,
  description,
  onSubmit,
  formClassName,
  children,
}: {
  readonly icon: React.ComponentType<{ className?: string }>
  readonly title: string
  readonly description: string
  readonly onSubmit: React.FormEventHandler<HTMLFormElement>
  readonly formClassName?: string
  readonly children: React.ReactNode
}): React.JSX.Element {
  return (
    <Card className="border-0 shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className="size-5" />
          {title}
        </CardTitle>
        <CardDescription className="text-pretty">{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={onSubmit}
          className={formClassName}
        >
          {children}
        </form>
      </CardContent>
    </Card>
  )
}

/**
 * The `onSuccess` of every step: refetches the status, notifies and goes wherever the backend
 * says (`currentStep`), or to `/` when the setup is done. The destination belongs to the
 * backend; the screen only obeys.
 */
export function useSetupStepSuccess(
  message: string = m.setup_step_done(),
): (data: SetupStepStatusResponse, client: QueryClient) => Promise<void> {
  const router = useRouter()

  return async (data, client) => {
    await invalidateResources(client, [['setup']])
    toast.success(message)
    if (data.completed) {
      // Here, before leaving: the `success` state is dispatched only after this
      // callback resolves, when the /setup layout (and its mutation-cache
      // listener) is already unmounted, so the secret outlived the wizard.
      clearSetupSecret()
      await router.navigate({ to: '/' })
      return
    }
    if (data.currentStep) {
      await router.navigate(SETUP_STEP_LINKS[data.currentStep])
    }
  }
}

type SetupStepFormOptions<TValues extends FieldValues, TPayload> = Merge<
  Omit<
    UseMutationFormOptions<TValues, SetupStepStatusResponse, TPayload>,
    'onSuccess'
  >,
  {
    /** The success toast; "Etapa concluída" when absent. */
    readonly message?: string
    /** What the step does after moving on (refresh the root loader). */
    readonly afterSuccess?: () => void
  }
>

/**
 * The form of a setup step: `useMutationForm` (validator, API error back on
 * the field, retry) whose success is the step's (`useSetupStepSuccess`).
 */
export function useSetupStepForm<TValues extends FieldValues, TPayload>({
  message,
  afterSuccess,
  ...options
}: SetupStepFormOptions<TValues, TPayload>): MutationForm<TValues, TPayload> {
  const onStepSuccess = useSetupStepSuccess(message)
  return useMutationForm({
    ...options,
    async onSuccess(data, _values, { client }) {
      await onStepSuccess(data, client)
      afterSuccess?.()
    },
  })
}
