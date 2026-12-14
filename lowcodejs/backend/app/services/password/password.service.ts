import bcrypt from 'bcryptjs'
import { Service } from 'fastify-decorators'

import { PasswordContract } from './password.contract'

// Single backend cost. Old hashes with a lower cost keep validating;
// bcrypt carries the cost in the hash itself.
const SALT_ROUNDS = 12

@Service()
export default class BcryptPasswordService implements PasswordContract {
  async hash(password: string): Promise<string> {
    return bcrypt.hash(password, SALT_ROUNDS)
  }

  async compare(plain: string, hashed: string): Promise<boolean> {
    return bcrypt.compare(plain, hashed)
  }
}
