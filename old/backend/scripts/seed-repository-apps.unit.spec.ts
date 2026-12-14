import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * `backend/scripts/seed-repository-apps.mjs` took the
 * MASTER password only from `--password`, visible in `ps`, in
 * `/proc/<pid>/cmdline` for the whole run and in the shell history.
 */
const SCRIPT = join(import.meta.dirname, 'seed-repository-apps.mjs')

type SignIn = { body: string; argv: string[] }

/**
 * Runs the script against a local server that records the sign-in body and
 * answers 401, so the run stops right after authenticating.
 */
async function signInWith(env: Record<string, string>): Promise<SignIn> {
  const bodies: string[] = []
  const server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk: Buffer) => {
      body += chunk.toString()
    })
    request.on('end', () => {
      bodies.push(body)
      response.statusCode = 401
      response.end('{}')
    })
  })
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const address: AddressInfo | string | null = server.address()
  let port = 0
  if (address && typeof address === 'object') port = address.port

  const argv = [
    SCRIPT,
    '--url',
    `http://127.0.0.1:${port}`,
    '--email',
    'master@lowcodejs.test',
  ]
  await new Promise<void>((resolve) => {
    const child = spawn(process.execPath, argv, {
      env: { ...process.env, ...env },
      stdio: 'ignore',
    })
    child.on('exit', () => resolve())
  })
  server.close()

  return { body: bodies[0] ?? '', argv }
}

describe('seed-repository-apps > MASTER password', () => {
  it('reads the password from LOWCODEJS_PASSWORD, outside argv', async () => {
    const { body, argv } = await signInWith({
      LOWCODEJS_PASSWORD: 'senha-do-ambiente',
    })

    expect(body).toContain('senha-do-ambiente')
    expect(argv.join(' ')).not.toContain('senha-do-ambiente')
  })
})
