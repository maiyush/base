import { createFileRoute, isRedirect, redirect } from '@tanstack/react-router'

import { HTTPError, HTTPErrorCode } from '#/integrations/tanstack-query/http'
import { profileQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute(
  '/_authentication/forgot-password/reset-password/',
)({
  beforeLoad: async ({ context }) => {
    try {
      const user = await context.queryClient.query({
        ...profileQueryOptions(),
        staleTime: 'static',
      })
      if (!user) {
        throw redirect({ to: '/forgot-password' })
      }
      // Sessao comum (o `/profile` respondeu): a pessoa esta logada e troca a
      // senha pelo Perfil. Esta tela so serve a sessao de recuperacao, e o
      // `update-password` recusaria com 403 SESSION_SCOPE_FORBIDDEN depois de
      // a pessoa preencher tudo (auditoria 2026-10-26).
      throw redirect({ to: '/profile' })
    } catch (e) {
      // `redirect()` returns a `Response` with the options in `.options`, never
      // an object with `to` at the root — the old check (`'to' in e`) was always
      // false. Here the destination matched and the defect did not show; use
      // `isRedirect`, which is the check TanStack Router exposes.
      if (isRedirect(e)) throw e
      // The `validate-code` session has the PASSWORD_RECOVERY scope: `/profile`
      // rejects it with 403 SESSION_SCOPE_FORBIDDEN, and that is exactly what
      // authorizes resetting the password. With no session at all the error is 401.
      if (HTTPError.hasCode(e, HTTPErrorCode.SESSION_SCOPE_FORBIDDEN)) {
        return
      }
      throw redirect({ to: '/forgot-password' })
    }
  },
  head: createRouteHead({ title: m.auth_reset_password_page_title }),
})
