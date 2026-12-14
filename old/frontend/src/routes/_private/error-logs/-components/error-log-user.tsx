import { populatedRef, refId } from '#/lib/populated-ref'
import { m } from '#/paraglide/messages.js'
import type { AdministratorErrorLogShowResponse } from '@lowcodejs/shared'

type ErrorLogUserProps = {
  readonly user: AdministratorErrorLogShowResponse['user']
  // On the detail the e-mail goes next to the name; on the grid, only in the `title`.
  readonly withEmail?: boolean
}

/**
 * The e-mail of the error author, or empty. The ref may arrive as the id in text
 * (an account that no longer exists), and then there is no e-mail to show.
 */
export function errorLogUserEmail(
  user: AdministratorErrorLogShowResponse['user'],
): string {
  return populatedRef(user)?.email ?? ''
}

/**
 * Who made the failed request. Without a user it shows "Não informado"; with the
 * raw id (the ref did not resolve) it shows the id. Never the "()" of an empty name and
 * e-mail the detail showed when the API returned only the id.
 */
export function ErrorLogUser({
  user,
  withEmail = false,
}: ErrorLogUserProps): React.JSX.Element {
  if (!user) {
    return (
      <span className="text-muted-foreground">{m.common_not_provided()}</span>
    )
  }

  const populated = populatedRef(user)
  if (!populated) {
    return (
      <span
        className="font-mono text-xs text-muted-foreground"
        title={m.error_logs_error_log_user_account_not_found()}
      >
        {refId(user)}
      </span>
    )
  }

  const label = populated.name || populated.email || populated._id

  return (
    <span
      className="font-medium"
      title={populated.email}
    >
      {label}
      {withEmail && populated.email && populated.name && ' '}
      {withEmail && populated.email && populated.name && (
        <span className="font-normal text-muted-foreground">
          ({populated.email})
        </span>
      )}
    </span>
  )
}
