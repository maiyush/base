export abstract class PasswordContract {
  /** Hash of the plain-text password. */
  abstract hash(password: string): Promise<string>

  /** `true` when the plain text matches the hash. */
  abstract compare(plain: string, hashed: string): Promise<boolean>
}
