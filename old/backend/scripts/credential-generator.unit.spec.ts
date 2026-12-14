import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * The generator kept any non-empty PASSWORDS_ENCRYPTION_KEY, so the
 * public `.env.example` placeholder survived the documented setup and every
 * secret at rest was encrypted with a known key.
 */
const PLACEHOLDER = 'GENERATE_YOUR_OWN_PASSWORDS_ENCRYPTION_KEY'
const SCRIPT = join(import.meta.dirname, 'credential-generator.sh')

/** Runs a copy of the script in a scratch repo root holding `.env`; returns the root. */
function run(env: string): string {
  const root = mkdtempSync(join(tmpdir(), 'credential-generator-'))
  mkdirSync(join(root, 'backend', 'scripts'), { recursive: true })
  const script = join(root, 'backend', 'scripts', 'credential-generator.sh')
  copyFileSync(SCRIPT, script)
  writeFileSync(join(root, '.env'), env, { mode: 0o644 })

  execFileSync('bash', [script], { stdio: 'pipe' })

  return root
}

function generate(env: string): string {
  return readFileSync(join(run(env), '.env'), 'utf8')
}

function keyIn(env: string): string | undefined {
  return env
    .split('\n')
    .find((line) => line.startsWith('PASSWORDS_ENCRYPTION_KEY='))
    ?.slice('PASSWORDS_ENCRYPTION_KEY='.length)
}

describe('credential-generator > PASSWORDS_ENCRYPTION_KEY', () => {
  it('replaces the placeholder of a freshly copied .env.example', () => {
    const env = generate(
      [
        'JWT_PRIVATE_KEY=GENERATE_YOUR_OWN_PRIVATE_KEY',
        `PASSWORDS_ENCRYPTION_KEY=${PLACEHOLDER}`,
        '',
      ].join('\n'),
    )

    expect(keyIn(env)).toMatch(/^[0-9a-f]{64}$/)
  })

  it('keeps an operator key as it is', () => {
    const env = generate(
      [
        'JWT_PRIVATE_KEY=GENERATE_YOUR_OWN_PRIVATE_KEY',
        `PASSWORDS_ENCRYPTION_KEY=${'a'.repeat(64)}`,
        '',
      ].join('\n'),
    )

    expect(keyIn(env)).toBe('a'.repeat(64))
  })

  // What the placeholder already sealed stays readable on the read side:
  // unseal always tries the published placeholder last (see "still opens what
  // the published placeholder sealed after the key changes" in
  // secret-crypto.unit.spec.ts). So the generator no longer has to keep the
  // public key on an installation that already ran.
  it('replaces the placeholder of an installation that already ran too', () => {
    const env = generate(
      [
        'JWT_PRIVATE_KEY=LS0tLS1CRUdJTiBQUklWQVRFIEtFWS0tLS0t',
        `PASSWORDS_ENCRYPTION_KEY=${PLACEHOLDER}`,
        '',
      ].join('\n'),
    )

    expect(keyIn(env)).toMatch(/^[0-9a-f]{64}$/)
    expect(keyIn(env)).not.toBe(PLACEHOLDER)
  })
})

/**
 * Without the dedicated key the install sealed with COOKIE_SECRET, which the
 * generator rotates. The old value goes to the transition variable, so the
 * read side and migration 81 still open what it sealed.
 */
describe('credential-generator > PASSWORDS_ENCRYPTION_KEY_PREVIOUS', () => {
  function line(env: string, name: string): string | undefined {
    return env
      .split('\n')
      .find((entry) => entry.startsWith(`${name}=`))
      ?.slice(name.length + 1)
  }

  it('carries the old COOKIE_SECRET when there was no dedicated key', () => {
    const env = generate(`COOKIE_SECRET=${'b'.repeat(64)}\n`)

    expect(line(env, 'PASSWORDS_ENCRYPTION_KEY_PREVIOUS')).toBe('b'.repeat(64))
    expect(keyIn(env)).toMatch(/^[0-9a-f]{64}$/)
    expect(line(env, 'COOKIE_SECRET')).not.toBe('b'.repeat(64))
  })

  it('leaves it out when the dedicated key already existed', () => {
    const env = generate(
      `COOKIE_SECRET=${'b'.repeat(64)}\nPASSWORDS_ENCRYPTION_KEY=${'a'.repeat(64)}\n`,
    )

    expect(line(env, 'PASSWORDS_ENCRYPTION_KEY_PREVIOUS')).toBeUndefined()
  })

  it('leaves it out on a fresh .env.example', () => {
    const env = generate('COOKIE_SECRET=GENERATE_YOUR_OWN_COOKIE_SECRET\n')

    expect(line(env, 'PASSWORDS_ENCRYPTION_KEY_PREVIOUS')).toBeUndefined()
  })
})

/**
 * The generated signing, vault and URL keys were appended to a .env
 * left 0644 by the setup's `cp` under the usual umask.
 */
describe('credential-generator > file mode', () => {
  it('leaves the .env readable by its owner only', () => {
    const root = run('JWT_PRIVATE_KEY=GENERATE_YOUR_OWN_PRIVATE_KEY\n')

    expect(statSync(join(root, '.env')).mode & 0o777).toBe(0o600)
  })
})

/**
 * `backend/.env.test` is versioned with test-only values; the keys the suite
 * signs with live in the git-ignored `backend/.env.test.local`, loaded first
 * by `start/env.ts`. The generator writes them there and never into the
 * versioned file.
 */
describe('credential-generator > test keys', () => {
  function scratchRoot(): { root: string; script: string } {
    const root = mkdtempSync(join(tmpdir(), 'credential-generator-'))
    mkdirSync(join(root, 'backend', 'scripts'), { recursive: true })
    const script = join(root, 'backend', 'scripts', 'credential-generator.sh')
    copyFileSync(SCRIPT, script)
    return { root, script }
  }

  it('writes the test keys to backend/.env.test.local, leaving .env.test untouched', () => {
    const { root, script } = scratchRoot()
    const versioned = 'NODE_ENV=test\nDB_PASSWORD=lowcodejs\n'
    writeFileSync(join(root, 'backend', '.env.test'), versioned)

    execFileSync('bash', [script], { stdio: 'pipe' })

    expect(readFileSync(join(root, 'backend', '.env.test'), 'utf8')).toBe(
      versioned,
    )
    const local = readFileSync(join(root, 'backend', '.env.test.local'), 'utf8')
    expect(local).toMatch(/^JWT_PRIVATE_KEY=.+$/m)
    expect(local).toMatch(/^COOKIE_SECRET=[0-9a-f]{64}$/m)
    expect(
      statSync(join(root, 'backend', '.env.test.local')).mode & 0o777,
    ).toBe(0o600)
  })

  it('writes only to the files given as arguments', () => {
    const { root, script } = scratchRoot()
    writeFileSync(join(root, 'backend', '.env'), 'NODE_ENV=test\n')
    writeFileSync(join(root, '.env'), 'NODE_ENV=development\n')

    execFileSync('bash', [script, 'backend/.env'], { stdio: 'pipe' })

    expect(readFileSync(join(root, 'backend', '.env'), 'utf8')).toMatch(
      /^COOKIE_SECRET=/m,
    )
    expect(readFileSync(join(root, '.env'), 'utf8')).toBe(
      'NODE_ENV=development\n',
    )
  })
})
