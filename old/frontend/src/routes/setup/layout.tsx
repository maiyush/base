import { useQueryClient } from '@tanstack/react-query'
import {
  Outlet,
  createFileRoute,
  redirect,
  useLocation,
} from '@tanstack/react-router'
import React, { useEffect, useState } from 'react'

import { AuthShell } from '#/components/common/auth-shell'
import { HTTPError, HTTPErrorCode } from '#/integrations/tanstack-query/http'
import { setupStatusQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { settle } from '#/lib/detached'
import { SETUP_STEPS } from '#/lib/entity'
import { clearSetupSecret } from '#/lib/setup-secret'
import { SETUP_STEP_LINKS } from '#/lib/setup-step-links'
import type { SetupStep } from '@lowcodejs/shared'

import { BlockedDialog } from './-components/blocked-dialog'
import { SecretGate } from './-components/secret-gate'
import { Stepper } from './-components/stepper'
import { validateSetupSearch } from './-search'
import { confirmSetupSecret } from './-secret-check'

function resolveCurrentStep(pathname: string): SetupStep {
  const segment = pathname.replace('/setup/', '').replace('/', '')
  const matched = SETUP_STEPS.find((step) => step === segment)

  if (matched) return matched

  return 'admin'
}

/** The wizard gate: still reading the secret, without it, or released. */
type SetupGate = 'checking' | 'locked' | 'unlocked'

export const Route = createFileRoute('/setup')({
  validateSearch: validateSetupSearch,
  beforeLoad: async ({ context, location }) => {
    // Fresh for 1 s: each step invalidates the status (GET) and navigates, and the
    // Identity step also does `router.invalidate()` -- which reruns this
    // `beforeLoad`. With the query `staleTime: 0`, it was two or three GETs of the
    // same status within a second (SETUP-03, SETUP-04). It only applies to a
    // status that knows the step: the one from SSR, without the secret
    // (`currentStep: null`), is refetched on the client with it -- otherwise an
    // out-of-order step got through unblocked right after the load (SETUP-10).
    const status = await context.queryClient.query({
      ...setupStatusQueryOptions(),
      staleTime: (query) => {
        if (query.state.data?.currentStep === null) return 0
        return 1_000
      },
    })

    if (status.completed) {
      throw redirect({ to: '/' })
    }

    const currentPath = location.pathname.replace('/setup/', '')
    const currentStep = status.currentStep ?? 'admin'

    // Bare `/setup` has no step: the screen was left with just the shell, without a
    // form. Goes to the step the installation is on.
    if (location.pathname === '/setup' || location.pathname === '/setup/') {
      throw redirect(SETUP_STEP_LINKS[currentStep])
    }
    // Without the secret the server does not count the step (`currentStep: null`). It is the
    // case of the SSR of an F5: the secret only exists in `sessionStorage`. Without knowing
    // the step, there is nothing to block; the backend still rejects a wrong step.
    if (status.currentStep === null) return

    const currentStepIndex = SETUP_STEPS.indexOf(currentStep)
    const requestedStepIndex = SETUP_STEPS.findIndex(
      (step) => step === currentPath,
    )

    if (requestedStepIndex > currentStepIndex && requestedStepIndex >= 0) {
      throw redirect({
        ...SETUP_STEP_LINKS[currentStep],
        search: { blocked: currentPath },
      })
    }
  },
  component: SetupLayout,
})

function SetupLayout(): React.JSX.Element {
  const { blocked } = Route.useSearch()
  const location = useLocation()
  const currentStep = resolveCurrentStep(location.pathname)

  // The secret lives in `sessionStorage`, which does not exist on the server: on SSR
  // the gate would show for an instant before hydration dismissed it. The
  // state is born after the mount, and the stored secret goes through the server
  // before opening the steps: presence in the storage is not enough (F10-05).
  const [gate, setGate] = useState<SetupGate>('checking')
  const queryClient = useQueryClient()

  useEffect(() => {
    let active = true

    async function check(): Promise<void> {
      const confirmed = await confirmSetupSecret(queryClient)
      if (!active) return
      let next: SetupGate = 'locked'
      if (confirmed) next = 'unlocked'
      setGate(next)
    }

    settle(check())
    return (): void => {
      active = false
    }
  }, [queryClient])

  // The seven steps send the secret, and any of them may get it rejected: a
  // mistyped secret is only checked on the first submit. Here, and not on
  // each step: the wrong secret leaves `sessionStorage` and the gate comes back, with
  // the reason. The end of the wizard clears the secret in `useSetupStepSuccess`.
  useEffect(
    () =>
      queryClient.getMutationCache().subscribe((event) => {
        if (event.type !== 'updated') return
        const { state } = event.mutation

        if (
          state.status === 'error' &&
          HTTPError.hasCode(state.error, HTTPErrorCode.SETUP_SECRET_REQUIRED)
        ) {
          clearSetupSecret()
          setGate('locked')
        }
      }),
    [queryClient],
  )

  if (gate === 'checking') {
    return <AuthShell contentClassName="max-w-xl">{null}</AuthShell>
  }

  if (gate === 'locked') {
    return (
      <AuthShell contentClassName="max-w-xl">
        <SecretGate onUnlock={() => setGate('unlocked')} />
      </AuthShell>
    )
  }

  return (
    <AuthShell contentClassName="max-w-xl">
      <div className="flex flex-col gap-8">
        <Stepper currentStep={currentStep} />
        <Outlet />
        <BlockedDialog blocked={blocked} />
      </div>
    </AuthShell>
  )
}
