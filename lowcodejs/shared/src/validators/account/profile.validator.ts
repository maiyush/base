import {
  email,
  MESSAGE_LOCALES,
  requiredText,
  strongPassword,
  userMetadataValues,
  z,
} from '../../validator.js'

/**
 * The input contract of the user's own profile, the same on both sides
 * (_standards/architecture.md §10). The form builds the confirmation of the new
 * password, which the API does not receive, and that is why the screen shape stays in the frontend.
 */

export function profileUpdateBody() {
  return {
    name: requiredText(),
    email: email(),
    currentPassword: z.string().trim().max(255).optional(),
    // The message says "A nova senha" and not "A senha" because of the
    // `newPassword.regex` key of the map, and not because of a label passed to the block.
    newPassword: strongPassword().optional(),
    allowPasswordChange: z.boolean().default(false),
    notificationsEnabled: z.boolean().optional(),
    // The account language (`users.locale`): the one of the token claims, the e-mail and
    // the job (`i18n.md` §3). Absent, what was there stays.
    locale: z.enum(MESSAGE_LOCALES).optional(),
    // Only the `selfEdit` fields enter; the rest comes from the stored value.
    metadata: userMetadataValues(),
  }
}

export const AccountProfileUpdateValidator = z
  .object(profileUpdateBody())
  .superRefine((value, context) => {
    // Both passwords are required when `allowPasswordChange` is true: the change
    // needs both. Without that, `allowPasswordChange: true` without `newPassword`
    // passed and the use-case wrote the hash of an empty string.
    if (value.allowPasswordChange) {
      for (const field of ['currentPassword', 'newPassword'] as const) {
        if (value[field] !== undefined) continue

        context.addIssue({
          code: 'custom',
          input: value,
          path: [field],
          params: { rule: 'required' },
        })
      }
      return
    }

    // `newPassword` without `allowPasswordChange: true` is an error, not a no-op:
    // the silently dropped new password answered 200, and the client that forgot
    // the flag thought it changed the password.
    if (value.newPassword === undefined) return

    context.addIssue({
      code: 'custom',
      input: value,
      path: ['allowPasswordChange'],
      params: { rule: 'passwordChangeFlag' },
    })
  })

/**
 * The link sent to the new mailbox carries this code (`backend.md` §5.7 item 7).
 * The shape is only bounded: whether it opens anything is the use-case's answer.
 */
export const AccountProfileConfirmEmailValidator = z.object({
  code: z.string().trim().min(1).max(200),
})

export type AccountProfileUpdatePayload = z.input<
  typeof AccountProfileUpdateValidator
>

export type AccountProfileConfirmEmailPayload = z.infer<
  typeof AccountProfileConfirmEmailValidator
>
