import { Writable } from 'node:stream'

import { pino } from 'pino'
import { describe, expect, it } from 'vitest'

import { LOG_REDACT_PATHS } from '#core/logger'

/** Collects every JSON line the logger writes. */
class LineCollector extends Writable {
  readonly lines: Array<string> = []

  override _write(
    chunk: Buffer,
    _encoding: string,
    callback: (error?: Error | null) => void,
  ): void {
    this.lines.push(chunk.toString())
    callback()
  }
}

const SECRETS = {
  password: 'Senha-Forte-123!',
  currentPassword: 'Senha-Antiga-456!',
  accessToken: 'eyJhbGciOiJSUzI1NiJ9.access',
  refreshToken: 'eyJhbGciOiJSUzI1NiJ9.refresh',
  token: 'recovery-token-abc',
  cookie: 'accessToken=eyJhbGciOiJSUzI1NiJ9.cookie',
  authorization: 'Bearer lcai_secret_value',
  setCookie: 'refreshToken=eyJhbGciOiJSUzI1NiJ9.set; HttpOnly',
  cpf: '529.982.247-25',
  cnpj: '11.222.333/0001-81',
} as const

describe('logger redaction', () => {
  it('logs a sign-up without any credential, token or document in clear', () => {
    const output = new LineCollector()
    const log = pino(
      { redact: { paths: [...LOG_REDACT_PATHS], censor: '[Redacted]' } },
      output,
    )

    // The sign-up as the request and the response carry it, plus what a
    // careless `logger.info({ user })` would add.
    log.info(
      {
        req: {
          method: 'POST',
          url: '/authentication/sign-up',
          headers: {
            authorization: SECRETS.authorization,
            cookie: SECRETS.cookie,
          },
          body: {
            name: 'Maria',
            email: 'maria@example.com',
            password: SECRETS.password,
          },
        },
        res: { headers: { 'set-cookie': SECRETS.setCookie } },
        user: {
          email: 'maria@example.com',
          password: SECRETS.password,
          currentPassword: SECRETS.currentPassword,
          cpf: SECRETS.cpf,
          cnpj: SECRETS.cnpj,
        },
        session: {
          accessToken: SECRETS.accessToken,
          refreshToken: SECRETS.refreshToken,
        },
        token: SECRETS.token,
      },
      '[authentication > sign-up] created',
    )

    const written = output.lines.join('\n')
    for (const secret of Object.values(SECRETS)) {
      expect(written).not.toContain(secret)
    }
    // Identifiers stay: the line is still useful.
    expect(written).toContain('maria@example.com')
    expect(written).toContain('/authentication/sign-up')
    expect(written).toContain('[Redacted]')
  })
})
