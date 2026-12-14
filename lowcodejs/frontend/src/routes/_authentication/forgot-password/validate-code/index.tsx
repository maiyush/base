import { createFileRoute, redirect } from '@tanstack/react-router'

import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute(
  '/_authentication/forgot-password/validate-code/',
)({
  // The e-mail comes in the history state, not in `?email=`: in the URL it
  // stayed in the browser history, in proxy logs and in the `Referer` of
  // anything this page loads. History state lives only in the browser, so the
  // guard runs there too (`ssr: false`); the browser keeps it across F5
  // (_doc-lib/tanstack-router.md#guide/navigation, `state`;
  // _doc-lib/tanstack-start.md#guide/selective-ssr).
  ssr: false,
  beforeLoad: ({ location }) => {
    if (!location.state.recoveryEmail) {
      throw redirect({ to: '/forgot-password' })
    }
  },
  head: createRouteHead({ title: m.auth_validate_code_page_title }),
})
