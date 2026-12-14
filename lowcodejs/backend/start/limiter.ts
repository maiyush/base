import type { RateLimitGuard } from '#middleware/rate-limit.middleware'
import { RateLimitKey } from '#middleware/rate-limit.middleware'
import { SETUP_SECRET_HEADER } from '#middleware/setup-bootstrap.middleware'

const MINUTE = 60
const QUARTER_HOUR = 15 * MINUTE

/**
 * Named policies of the route limiter (`architecture.md` §3, `backend.md`
 * §4.10, `backend-fastify.md` §11 item 4), one per rule, cited on the route through
 * `RateLimitMiddleware.hook(LIMITER.<policy>)`. The engine is `@fastify/rate-limit`
 * with the counter in Redis (`app/middleware/rate-limit.middleware.ts`).
 *
 * Routes that cite the same policy share the bucket. The window is fixed: once exceeded,
 * the key stays blocked until it closes, and that is why the authentication routes have
 * a 15-minute window.
 *
 * `failClosed`: on the authentication routes and the Setup steps, Redis being down
 * denies; on the others, it allows.
 */
export const LIMITER = {
  /**
   * Login with a double key, IP and account: by IP only, whoever has many IPs gets through;
   * by account only, one IP tries a common password against thousands of e-mails.
   * `penalize`: a correct login does not spend quota.
   */
  signInIp: {
    name: 'sign-in-ip',
    requests: 50,
    windowSeconds: QUARTER_HOUR,
    key: RateLimitKey.ip,
    penalize: true,
    failClosed: true,
  },
  signInAccount: {
    name: 'sign-in-account',
    requests: 5,
    windowSeconds: QUARTER_HOUR,
    key: RateLimitKey.email,
    penalize: true,
    failClosed: true,
  },
  /** Open sign-up: each account becomes a table and a script on the server. */
  signUp: {
    name: 'sign-up',
    requests: 5,
    windowSeconds: QUARTER_HOUR,
    key: RateLimitKey.ip,
    failClosed: true,
  },
  recoveryRequestCode: {
    name: 'recovery-request-code',
    requests: 5,
    windowSeconds: QUARTER_HOUR,
    key: RateLimitKey.ipAndEmail,
    failClosed: true,
  },
  recoveryValidateCode: {
    name: 'recovery-validate-code',
    requests: 10,
    windowSeconds: QUARTER_HOUR,
    key: RateLimitKey.ipAndEmail,
    penalize: true,
    failClosed: true,
  },
  passwordReset: {
    name: 'password-reset',
    requests: 10,
    windowSeconds: QUARTER_HOUR,
    key: RateLimitKey.user,
    failClosed: true,
  },
  sessionRefresh: {
    name: 'session-refresh',
    requests: 30,
    windowSeconds: MINUTE,
    key: RateLimitKey.ip,
    failClosed: false,
  },
  /** The Setup Wizard steps, a single bucket per IP. */
  setupStep: {
    name: 'setup-step',
    requests: 20,
    windowSeconds: QUARTER_HOUR,
    key: RateLimitKey.ip,
    failClosed: true,
  },
  /**
   * `GET /setup/status` is anonymous and answers more to whoever brings the bootstrap
   * secret: without a quota, it was an oracle to test secrets at will. Only
   * whoever sends the header counts; the query without it (the frontend deciding
   * between wizard and login) spends nothing. Redis down allows: the secret is drawn
   * with entropy, and the wizard cannot lock up because of the counter.
   */
  setupStatus: {
    name: 'setup-status',
    requests: 60,
    windowSeconds: QUARTER_HOUR,
    key: RateLimitKey.ip,
    skip: (request) => typeof request.headers[SETUP_SECRET_HEADER] !== 'string',
    failClosed: false,
  },
  /**
   * Anonymous record write (public form, open collaboration): per
   * IP and per table, only without a session.
   */
  rowCreateAnonymous: {
    name: 'row-create-anonymous',
    requests: 20,
    windowSeconds: MINUTE,
    key: RateLimitKey.ipAndTable,
    skip: (request) => Boolean(request.actor),
    failClosed: true,
  },
  /**
   * Anonymous read of table, record and relation (public table, open
   * form): per IP, only without a session, one bucket for every read route.
   * Without a quota, a script reads the whole tenant base (F2-09). 120 per minute
   * covers the public page, which opens table, list and relations at once.
   */
  readAnonymous: {
    name: 'read-anonymous',
    requests: 120,
    windowSeconds: MINUTE,
    key: RateLimitKey.ip,
    skip: (request) => Boolean(request.actor),
    failClosed: false,
  },
  userLookup: {
    name: 'user-lookup',
    requests: 120,
    windowSeconds: MINUTE,
    key: RateLimitKey.user,
    failClosed: false,
  },
  /** Anonymous MCP server: the secret cannot be guessed, what is contained is the volume. */
  mcp: {
    name: 'mcp',
    requests: 120,
    windowSeconds: MINUTE,
    key: RateLimitKey.ip,
    failClosed: false,
  },
  uploadPart: {
    name: 'upload-part',
    requests: 300,
    windowSeconds: MINUTE,
    key: RateLimitKey.ip,
    failClosed: false,
  },
  settingTestEmail: {
    name: 'setting-test-email',
    requests: 10,
    windowSeconds: MINUTE,
    key: RateLimitKey.ip,
    failClosed: false,
  },
  settingTestStorage: {
    name: 'setting-test-storage',
    requests: 10,
    windowSeconds: MINUTE,
    key: RateLimitKey.ip,
    failClosed: false,
  },
  /**
   * An expensive or sensitive route, even when authenticated: limit per user, so one
   * user does not exhaust everybody's quota.
   */
  export: {
    name: 'export',
    requests: 10,
    windowSeconds: MINUTE,
    key: RateLimitKey.user,
    failClosed: false,
  },
  import: {
    name: 'import',
    requests: 10,
    windowSeconds: MINUTE,
    key: RateLimitKey.user,
    failClosed: false,
  },
  upload: {
    name: 'upload',
    requests: 60,
    windowSeconds: MINUTE,
    key: RateLimitKey.user,
    failClosed: false,
  },
  settingTestConnection: {
    name: 'setting-test-connection',
    requests: 10,
    windowSeconds: MINUTE,
    key: RateLimitKey.user,
    failClosed: false,
  },
  /**
   * Inserting Google Drive files: each request calls Google (token check, metadata, thumbnail)
   * and creates up to 50 rows, so it is a per-user quota.
   */
  googleDriveInsert: {
    name: 'google-drive-insert',
    requests: 20,
    windowSeconds: MINUTE,
    key: RateLimitKey.user,
    failClosed: true,
  },
  /**
   * Document transcription: each request takes an upload and calls the external
   * API configured in the extension, so it is a per-user quota.
   */
  docTranscription: {
    name: 'doc-transcription',
    requests: 10,
    windowSeconds: MINUTE,
    key: RateLimitKey.user,
    failClosed: false,
  },
  accountUpdate: {
    name: 'account-update',
    requests: 10,
    windowSeconds: MINUTE,
    key: RateLimitKey.user,
    failClosed: false,
  },
} as const satisfies Record<string, RateLimitGuard>
