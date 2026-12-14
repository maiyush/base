import type { User } from '@lowcodejs/shared'

import type { Paginated } from '#core/response'

/** The account as the API answers it: never the password hash. */
export type UserResponse = Omit<User, 'password'>

/**
 * Account read models → the response shape every account route answers
 * (users, profile, sessions): shared by the resources of the module.
 */
export class UserPresenter {
  /** Takes the hash out before the account leaves through the API. */
  static response(user: User): UserResponse {
    const { password: _password, ...rest } = user
    return rest
  }

  static paginated(paginated: Paginated<User>): Paginated<UserResponse> {
    return {
      ...paginated,
      data: paginated.data.map((user) => UserPresenter.response(user)),
    }
  }
}
