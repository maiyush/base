import { z } from '../../validator.js'
import { AdministratorUserShowResponse } from '../administrator/users.response.js'

/** The accounts signed in on this browser and which one is active. */
export const AuthenticationSessionAccountsResponse = z.object({
  activeAccountId: z.string().nullable(),
  accounts: z.array(AdministratorUserShowResponse),
})
export type AuthenticationSessionAccountsResponse = z.infer<
  typeof AuthenticationSessionAccountsResponse
>
