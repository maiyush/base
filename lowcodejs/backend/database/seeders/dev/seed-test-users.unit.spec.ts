import { describe, expect, it } from 'vitest'

import { SeedTestUsers } from './seed-test-users'

/**
 * The dev seed created an ADMINISTRATOR with the literal password `Teste@123`, published
 * in the repository, and deleted every `*@demo.com` without looking at the workspace. Run
 * on a real installation, it was a known administrator door.
 */
const LOCAL = 'mongodb://127.0.0.1:27017/lowcodejs'

describe('SeedTestUsers.refusal', () => {
  it('refuses a database off this machine, whatever NODE_ENV says', () => {
    expect(
      SeedTestUsers.refusal({
        databaseUrl: 'mongodb://u:p@db.prod.example.com:27017/lowcodejs',
        password: 'Forte#2026x',
      }),
    ).toMatch(/db\.prod\.example\.com/)
  })

  it('refuses without DEMO_PASSWORD, instead of falling back to a password from the file', () => {
    expect(SeedTestUsers.refusal({ databaseUrl: LOCAL, password: '' })).toMatch(
      /DEMO_PASSWORD/,
    )
  })

  it('allows it outside production with the environment password', () => {
    expect(
      SeedTestUsers.refusal({ databaseUrl: LOCAL, password: 'Forte#2026x' }),
    ).toBeNull()
  })
})
