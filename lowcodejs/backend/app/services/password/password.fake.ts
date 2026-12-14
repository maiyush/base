import { PasswordContract } from './password.contract'

/**
 * A readable hash for unit specs (`domain.md` §10): `hash:<plain>`, the same
 * form the account fixtures seed, with no bcrypt round. `compare` checks that
 * form, so a spec reads which password was stored without paying the cost.
 */
export class PasswordFake extends PasswordContract {
  hash(password: string): Promise<string> {
    return Promise.resolve(`hash:${password}`)
  }

  compare(plain: string, hashed: string): Promise<boolean> {
    return Promise.resolve(hashed === `hash:${plain}`)
  }
}
