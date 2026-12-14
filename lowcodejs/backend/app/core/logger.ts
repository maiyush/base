import { pino } from 'pino'

import { Env } from '#start/env'

/**
 * The application log: the Pino that Fastify already uses
 * (`_doc-lib/fastify.md#Reference/Logging`), a single instance for the kernel
 * (`loggerInstance`) and for the `catch` of each use case
 * (`logger.error({ err: error }, '[<resource> > <action>][error]')`,
 * `backend.md` §4.2).
 *
 * Outside a request there is no `request.log`, and the use-case does not receive
 * the request: that is why the log lives here, and not in the controller.
 */
let level = 'info'
if (Env.isTest()) level = 'error'

/**
 * Credentials, secrets and documents never reach the log in clear text
 * (`backend.md` §5.5, `backend-fastify.md` §11 #1; Pino redaction through
 * `_doc-lib/fastify.md#Reference/Logging`). Pino's `*` matches a single level:
 * `*.*.password` catches the `req.body.password` of a logged request object.
 * CPF and CNPJ of a dynamic table live in a slug chosen by the user, with no
 * fixed path: the barrier there is not logging the request body.
 */
const SENSITIVE_KEYS = [
  'password',
  'currentPassword',
  'newPassword',
  'token',
  'accessToken',
  'refreshToken',
  'secret',
  'cpf',
  'cnpj',
] as const

export const LOG_REDACT_PATHS: ReadonlyArray<string> = [
  ...SENSITIVE_KEYS.flatMap((key) => [key, `*.${key}`, `*.*.${key}`]),
  'req.headers.authorization',
  'req.headers.cookie',
  'headers.authorization',
  'headers.cookie',
  'headers["set-cookie"]',
  'res.headers["set-cookie"]',
]

export const logger = pino({
  level,
  redact: { paths: [...LOG_REDACT_PATHS], censor: '[Redacted]' },
})
