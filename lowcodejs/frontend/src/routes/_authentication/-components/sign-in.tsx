import { EnvelopeIcon } from '@phosphor-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, getRouteApi, useRouter } from '@tanstack/react-router'
import React from 'react'
import { toast } from 'sonner'

import {
  AuthInputField,
  AuthPasswordField,
  AuthSubmitButton,
} from '#/components/common/auth-shell'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Field, FieldDescription, FieldGroup } from '#/components/ui/field'
import { useMutationForm } from '#/hooks/use-mutation-form'
import { useAuthenticationSignInMutation } from '#/integrations/tanstack-query/mutations/user'
import { menusAllQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import { profileQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { workspacesQueryOptions } from '#/integrations/tanstack-query/queries/workspace'
import { guardSubmit } from '#/lib/form-errors'
import { resolveInitialMenuRoute } from '#/lib/menu/initial-menu-route'
import { DEFAULT_ROUTE } from '#/lib/menu/menu-access-permissions'
import { m } from '#/paraglide/messages.js'
import {
  AuthenticationSessionSignInValidator,
  isSafeHref,
} from '@lowcodejs/shared'

const route = getRouteApi('/_authentication/_sign-in/')

function toastWelcome(): void {
  toast.success(m.auth_sign_in_signed_successfully(), {
    description: m.auth_sign_in_welcome(),
  })
}

export function SignInPage(): React.JSX.Element {
  const router = useRouter()
  const { redirect } = route.useSearch()
  const queryClient = useQueryClient()

  const { form, isPending, onSubmit } = useMutationForm({
    validator: AuthenticationSessionSignInValidator,
    defaults: {
      email: '',
      password: '',
    },
    fields: ['email', 'password'],
    mutation: useAuthenticationSignInMutation,
    error: m.auth_sign_in_error(),
    payload: (values) => values,
    async onSuccess({ user, workspaces }) {
      queryClient.clear()
      // `mutationFn` already read the profile and the workspaces: seeded here, the
      // next route guard and the workspace selector do not fetch them again (the
      // `/workspaces` went out twice right after sign-in, AUTH-04/AUTH-07a).
      queryClient.setQueryData(profileQueryOptions().queryKey, user)
      queryClient.setQueryData(workspacesQueryOptions().queryKey, workspaces)

      // Link opened without a session: sign-in goes back to it, not to the home
      // route. `validateSearch` already rejected a destination from another origin.
      if (redirect) {
        toastWelcome()
        void router.navigate({ href: redirect, replace: true })
        return
      }

      const menus = await queryClient.query(menusAllQueryOptions())
      const initialRoute = resolveInitialMenuRoute(menus)

      if (initialRoute?.type === 'external') {
        // Same guard as `sidebar.tsx` and `profile.tsx`: the destination comes from the
        // `url` of a menu item, and here it navigates right after sign-in.
        if (isSafeHref(initialRoute.href)) {
          window.location.assign(initialRoute.href)
        }
        return
      }

      toastWelcome()

      // Sign-in enters the **default workspace**: the installation became it, and the
      // installation plan was left only for administration. `href` because the path comes from the
      // menu (database) and is not a typed `to`.
      // The default workspace was already elected and saved by the sign-in
      // `mutationFn`, which needs it before the first scoped request.

      void router.navigate({
        href: initialRoute?.path ?? DEFAULT_ROUTE,
        replace: true,
      })
    },
  })

  return (
    <div
      data-testid="sign-in-page"
      className="flex flex-col gap-6"
    >
      <Card className="border-0 shadow-none">
        <CardHeader>
          <CardTitle className="heading-card">{m.common_sign_in()}</CardTitle>
          <CardDescription className="text-pretty">
            {m.auth_sign_in_sign_access_platform()}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form
            method="post"
            data-testid="sign-in-form"
            onSubmit={guardSubmit(onSubmit)}
          >
            <FieldGroup>
              <AuthInputField
                control={form.control}
                name="email"
                label="E-mail"
                testId="sign-in-email-input"
                placeholder="exemplo@mail.com"
                icon={<EnvelopeIcon />}
                trim
              />

              <AuthPasswordField
                control={form.control}
                name="password"
                label={m.common_password()}
                testId="sign-in-password-input"
                subject="senha"
                toggleTestId="sign-in-password-toggle-btn"
              />

              <Field>
                <AuthSubmitButton
                  testId="sign-in-submit-btn"
                  isPending={isPending}
                >
                  {m.common_sign_in()}
                </AuthSubmitButton>

                <FieldDescription className="text-right">
                  <Link
                    to="/forgot-password"
                    data-testid="forgot-password-link"
                    // A link alone on its line, not inside a sentence: at least
                    // 24 px tall to tap (WCAG 2.5.8).
                    className="inline-flex min-h-6 items-center underline underline-offset-2"
                  >
                    {m.auth_sign_in_forgot_password()}
                  </Link>
                </FieldDescription>
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      <div className="text-center text-sm">
        <FieldDescription>
          {m.auth_sign_in_dont_have_account()}{' '}
          <Link
            to="/sign-up"
            data-testid="sign-up-link"
            className="underline underline-offset-2"
          >
            {m.auth_sign_up_create_account()}
          </Link>
        </FieldDescription>
      </div>
    </div>
  )
}
