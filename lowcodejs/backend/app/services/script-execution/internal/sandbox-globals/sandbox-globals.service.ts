import { createHash } from 'node:crypto'

import { UNSAFE_PATH_REGEX, isSafeHref } from '@lowcodejs/shared'
import { NOTIFICATION_TYPE } from '@lowcodejs/shared'
import type { JsonObject, RowInferredValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { BASE_LOCALE, I18nText } from '#core/i18n'
import type { ParamMessage } from '#core/i18n'
import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { ObjectIds } from '#repositories/shared/object-id'
import { UserRepository } from '#repositories/user/user.repository'
import { DateContract } from '#services/date/date.contract'
import FieldService from '#services/field/field.service'
import IdentifierService from '#services/identifier/identifier.service'
import { MailContract } from '#services/mail/mail.contract'
import NotificationService, {
  type NotifyAction,
} from '#services/notification/notification.service'
import type { RateLimitRule } from '#services/rate-limit/rate-limit.contract'
import { RateLimitContract } from '#services/rate-limit/rate-limit.contract'
import { ROW_NATIVE_KEYS } from '#services/row/row.service'
import type { ScriptDocument } from '#services/script-execution/script-execution.contract'
import type {
  ContextApi,
  EmailApi,
  ScriptEmailResult,
  FieldApi,
  FieldDefinition,
  NotifyApi,
  SandboxGlobals,
  SandboxUser,
  SandboxUserRef,
  UsersApi,
  UtilsApi,
} from '#services/script-execution/script-execution.contract'
import type { ExecutionContext } from '#services/script-execution/script-execution.contract'
import SlugService from '#services/slug/slug.service'
import WorkspaceService from '#services/workspace/workspace.service'
import { Env } from '#start/env'

export type BuildSandboxParams = {
  readonly doc: ScriptDocument
  readonly tableSlug: string
  readonly fields: FieldDefinition[]
  readonly context: ExecutionContext
  /** Shared buffer: the intercepted console writes here. */
  readonly logs: string[]
}

/**
 * Log buffer caps.
 *
 * The `logs` the intercepted console feeds lives **in the host**
 * (`script-execution.service.ts`), outside the isolate `memoryLimit`: a
 * `for (;;) console.log('A'.repeat(1e6))` filled the heap of the whole API process
 * before the 5 s watchdog discarded the isolate.
 *
 * Three caps, because the cost has three shapes: number of entries, accumulated
 * bytes and size of a single entry. The truncation **shows** in the output
 * (the marker below goes in place of what was cut); discarding silently
 * would turn the cap into a script bug for whoever was debugging.
 */
const LOG_MAX_ENTRIES = 200
const LOG_MAX_TOTAL_BYTES = 64 * 1024
const LOG_MAX_ENTRY_BYTES = 4 * 1024
const LOG_TRUNCATED_MARK =
  '[LOG TRUNCADO] limite de log do script atingido; o restante foi descartado'
const LOG_ENTRY_TRUNCATED_MARK = '… [entrada truncada]'

/**
 * Sandbox e-mail quota, per **environment**.
 *
 * The relay is not anonymous — it goes out signed by the installation SMTP domain —, so
 * the cap belongs to the environment and not to the script: a `beforeSave` fires on every row
 * write, and they are all the same sender in the eyes of the recipient. The store is the
 * Redis that `RateLimitContract` already uses for the login quota; an in-memory
 * counter does not survive more than one replica.
 *
 * 50 sends/hour covers the real automation (approval notice, daily summary) and
 * cuts the 500 loop of the abuse path.
 */
const EMAIL_QUOTA: RateLimitRule = {
  name: 'script-email',
  requests: 50,
  durationSeconds: 3600,
  blockSeconds: 3600,
}

/** Recipients per call. A team notification, not a mailing list. */
const EMAIL_MAX_RECIPIENTS = 20

/**
 * Sandbox in-app notification quota, per **environment**.
 *
 * `notify.send` had no cap at all: a `beforeSave` with a loop wrote one
 * notification per recipient and emitted a socket event for each, on
 * every row write. It is a collection write plus socket fan-out, and the
 * account that pays is the whole installation's — the notification inbox of whoever
 * received becomes unusable along the way.
 *
 * The cap belongs to the environment, not to the script, for the same reason as e-mail: whoever
 * receives sees the installation, not the script that fired. The store is the same Redis
 * of `RateLimitContract`; an in-memory counter does not survive more than
 * one replica.
 *
 * 200 calls/hour is comfortably above the real automation (approval notice, queue
 * summary), and well below the abuse path loop. It is higher than the
 * e-mail one because the notification does not leave the installation: there is no SMTP reputation at
 * stake, only cost.
 */
const NOTIFY_QUOTA: RateLimitRule = {
  name: 'script-notify',
  requests: 200,
  durationSeconds: 3600,
  blockSeconds: 3600,
}

/**
 * Recipients per `notify.send` call.
 *
 * **Refuses**, does not cut: the environment member cut happens later,
 * inside `notification.service`, so cutting here could discard
 * precisely the members and deliver the notification to nobody, silently. The
 * e-mail can cut because there the cut comes *after* the allowlist.
 */
const NOTIFY_MAX_RECIPIENTS = 50

/** The paths only the platform fills; `field.set` does not reach them. */
const NATIVE_KEYS: ReadonlySet<string> = new Set(ROW_NATIVE_KEYS)

// The isolate covers code escape, not what the bridge does on the host: each exposed
// API runs with the process authority, and the cut (plan member,
// per-environment quota, per-call cap) is per bridge, here. Each cut has a
// case in `script-sandbox-authority.unit.spec.ts`.
/**
 * Builds the environment exposed to the user script: the `field`, `context`,
 * `email`, `users`, `notify`, `utils`, `console` APIs and the builtins allowlist.
 * Everything that touches the database or the network arrives by injection; nothing is instantiated here.
 */
@Service()
export default class SandboxGlobalsService {
  /** The log entry cut at the per-entry cap, with the cut marker. */
  private truncateLogEntry(text: string): string {
    if (text.length <= LOG_MAX_ENTRY_BYTES) return text
    return text.slice(0, LOG_MAX_ENTRY_BYTES) + LOG_ENTRY_TRUNCATED_MARK
  }

  /**
   * The `email.send`/`sendTemplate` refusal due to invalid input, or `null`. The
   * missing subject/content text belongs to each function.
   */
  private invalidEmailInput(
    to: ReadonlyArray<string>,
    subject: string,
    content: string,
    missingMessage: string,
  ): ScriptEmailResult | null {
    if (!Array.isArray(to) || to.length === 0) {
      return { success: false, message: 'Lista de emails inválida' }
    }
    if (!subject || !content) return { success: false, message: missingMessage }
    return null
  }

  /**
   * Normalizes user ids in any format accepted by USER fields:
   * string, ObjectId, populated object ({ _id }), arrays and nested arrays.
   * Returns unique ids as strings.
   */
  private normalizeUserIds(input: SandboxUserRef): string[] {
    const out: string[] = []

    const push = (value: SandboxUserRef): void => {
      if (!value) return
      if (Array.isArray(value)) {
        for (const item of value) push(item)
        return
      }
      if (typeof value === 'string') {
        const trimmed = value.trim()
        if (trimmed) out.push(trimmed)
        return
      }
      if (typeof value === 'object') {
        let nested: unknown = undefined
        if ('_id' in value) nested = value._id
        if (!nested && 'id' in value) nested = value.id
        // `{ _id }`, `{ id }` or the ObjectId itself (hex); an object without an id stays
        // out.
        const id = ObjectIds.idOfOrNull(nested) ?? ObjectIds.idOfOrNull(value)
        if (id) out.push(id)
        return
      }
      const asString = String(value)
      if (asString) out.push(asString)
    }

    push(input)

    return Array.from(new Set(out))
  }

  constructor(
    private readonly emailService: MailContract,
    private readonly notificationService: NotificationService,
    private readonly fieldService: FieldService,
    private readonly slugService: SlugService,
    private readonly dateService: DateContract,
    private readonly identifier: IdentifierService,
    private readonly users: UserRepository,
    private readonly workspace: WorkspaceService,
    private readonly rateLimit: RateLimitContract,
  ) {}

  build(params: BuildSandboxParams): SandboxGlobals {
    const { doc, tableSlug, fields, context, logs } = params
    // The APIs below are object literals: `this` inside them would point
    // to the literal itself, so the deps are captured here.
    const {
      emailService,
      notificationService,
      fieldService,
      slugService,
      dateService,
      identifier,
      workspace,
      rateLimit,
      users: userService,
    } = this
    const normalizeUserIds = this.normalizeUserIds.bind(this)
    const truncateLogEntry = this.truncateLogEntry.bind(this)
    const invalidEmailInput = this.invalidEmailInput.bind(this)

    // ── Capped log buffer ───────────────────────
    //
    // Single write point to `logs`: the intercepted console and the
    // `field.set` refusals go through here, so the cap applies to both.
    let logBytes = 0
    let logStopped = false
    const pushLog = (line: string): void => {
      if (logStopped) return

      if (logs.length >= LOG_MAX_ENTRIES || logBytes >= LOG_MAX_TOTAL_BYTES) {
        logStopped = true
        logs.push(LOG_TRUNCATED_MARK)
        return
      }

      const entry = truncateLogEntry(line)

      logBytes += entry.length
      logs.push(entry)
    }

    // Finds the field definition by slug, accepting `-` and `_` swapped.
    const findFieldDef = (slug: string): FieldDefinition | undefined => {
      return fields.find(
        (f) =>
          f.slug === slug ||
          slugService.toKey(f.slug) === slugService.toKey(slug) ||
          f.slug.replace(/-/g, '_') === slug ||
          f.slug === slug.replace(/_/g, '-'),
      )
    }

    // API `field`
    const field: FieldApi = {
      get(slug: string): RowInferredValue {
        return fieldService.read(doc, slug)
      },

      /**
       * Writes a **data field declared by the table**, and nothing else.
       *
       * Before, the target was `doc[fieldDef?.slug ?? slug]`: a key no
       * field declares went straight through. Since the `RowStore` `strict` accepts every
       * path it injects, `field.set('creator', '<outro id>')`
       * stamped a forged owner on every row written by any collaborator
       * of that table, and `field.set('trashedAt', null)` resurrected from the
       * trash.
       *
       * The guard lives here, not in the use-case copy-back, because this is the
       * only point common to both paths: the `RowStore` `insert()`/`save()`
       * passes the document itself to be written, and there is no copy-back
       * there to filter.
       */
      set(slug: string, value: RowInferredValue): void {
        const fieldDef = findFieldDef(slug)

        if (!fieldDef) {
          pushLog(
            `[WARN] field.set(${JSON.stringify(slug)}) ignorado: campo não declarado na tabela`,
          )
          return
        }

        if (
          NATIVE_KEYS.has(fieldDef.slug) ||
          UNSAFE_PATH_REGEX.test(fieldDef.slug)
        ) {
          pushLog(
            `[WARN] field.set(${JSON.stringify(slug)}) ignorado: campo preenchido pela plataforma`,
          )
          return
        }

        doc[fieldDef.slug] = fieldService.infer(value)
      },

      getAll(): ScriptDocument {
        const result: ScriptDocument = {}
        for (const f of fields) {
          result[f.slug] = doc[f.slug]
        }
        return result
      },

      getLabel(slug: string, value?: string): string {
        const fieldDef = findFieldDef(slug)
        const stored = fieldService.read(doc, slug)
        let val = value ?? ''
        if (
          value === undefined &&
          (typeof stored === 'string' || typeof stored === 'number')
        )
          val = String(stored)
        if (!fieldDef?.dropdown || !Array.isArray(fieldDef.dropdown)) return val
        const option = fieldDef.dropdown.find(
          (opt) => opt.id === val || opt.label === val,
        )
        return option?.label ?? val
      },
    }

    // `context` API (read only)
    const contextApi: ContextApi = Object.freeze({
      action: context.userAction,
      moment: context.executionMoment,
      userId: context.userId ?? '',
      isNew: context.isNew ?? false,
      appUrl: Env.APP_CLIENT_URL,
      reentrant: context.viaSaveHook ?? false,
      previous: context.previous ?? null,
      table: Object.freeze(
        context.tableInfo ?? {
          _id: '',
          name: '',
          slug: tableSlug,
        },
      ),
    })

    // ── E-mail relay: allowlist + quota ────────────
    //
    // `email.send` delivered arbitrary HTML to an arbitrary address with the installation
    // `from`: phishing with a legitimate sender, and the operator SMTP reputation
    // along with it. The filter that existed was `EMAIL_REGEX` in
    // `email.service.ts` -- format, not destination.
    //
    // A legitimate recipient here is whoever **is already tied to the environment**: the
    // script notifies the team of the record it is writing itself. Outside
    // an environment (installation plan) that tie does not exist, and the list comes out
    // empty -- fail closed, like the rest of the scope.
    //
    // The plan member list is resolved **once per execution** and serves
    // both the e-mail relay and `users.resolve` below: both
    // ask the same thing, and the script calls both in the same `beforeSave`.
    // `null` is the installation plan, not "no member". The cost is a
    // `findManyByIds` of the whole environment; if an environment with tens of
    // thousands of accounts hurts, swap it for a per-e-mail query on User.
    let planeMemberIds: string[] | null | undefined = undefined
    const currentPlaneMembers = async (): Promise<string[] | null> => {
      if (planeMemberIds === undefined) {
        planeMemberIds = await workspace.currentPlaneMemberIds()
      }
      return planeMemberIds
    }

    let memberEmails: Set<string> | null = null
    const allowedRecipients = async (to: string[]): Promise<string[]> => {
      if (!memberEmails) {
        const memberIds = await currentPlaneMembers()
        memberEmails = new Set<string>()
        if (memberIds && memberIds.length > 0) {
          const members = await userService.listActiveViews(memberIds)
          for (const member of members) {
            const address = String(member.email ?? '')
              .trim()
              .toLowerCase()
            if (address) memberEmails.add(address)
          }
        }
      }

      const wanted = new Set<string>()
      for (const raw of to) {
        if (typeof raw !== 'string') continue
        const address = raw.trim().toLowerCase()
        if (address && memberEmails.has(address)) wanted.add(address)
      }

      return Array.from(wanted).slice(0, EMAIL_MAX_RECIPIENTS)
    }

    const deliver = async (
      to: string[],
      subject: string,
      body: string,
    ): Promise<ScriptEmailResult> => {
      const recipients = await allowedRecipients(to)
      if (recipients.length === 0) {
        return {
          success: false,
          message: 'Nenhum destinatário é membro deste ambiente',
        }
      }

      const verdict = await rateLimit.consume(
        EMAIL_QUOTA,
        TenantScope.planeKey(TenantScope.currentWorkspaceId()),
      )
      if (!verdict.allowed) {
        return {
          success: false,
          message: 'Cota de e-mail do ambiente esgotada',
        }
      }

      await emailService.sendEmail({ body, subject, to: recipients })

      return {
        success: true,
        message: 'Email enviado com sucesso',
        recipients: recipients.length,
      }
    }

    // API `email`
    const email: EmailApi = {
      async send(
        to: string[],
        subject: string,
        body: string,
      ): Promise<ScriptEmailResult> {
        try {
          const invalid = invalidEmailInput(
            to,
            subject,
            body,
            'Assunto e corpo do email são obrigatórios',
          )
          if (invalid) return invalid

          return await deliver(to, subject, body)
        } catch (error: unknown) {
          logger.error({ err: error }, 'Erro na função email.send:')
          return { success: false, message: 'Erro interno ao enviar email' }
        }
      },

      async sendTemplate(
        to: string[],
        subject: string,
        message: string,
        data?: JsonObject,
      ): Promise<ScriptEmailResult> {
        try {
          const invalid = invalidEmailInput(
            to,
            subject,
            message,
            'Assunto e mensagem são obrigatórios',
          )
          if (invalid) return invalid

          // The script writes title and text in its own language; the frame (footer,
          // "Detalhes") goes out in the base language, with no recipient account to read.
          const body = await emailService.buildTemplate({
            template: 'notification',
            data: {
              title: subject,
              message,
              data: data ?? {},
            },
            locale: BASE_LOCALE,
          })

          return await deliver(to, subject, body)
        } catch (error: unknown) {
          logger.error({ err: error }, 'Erro na função email.sendTemplate:')
          return { success: false, message: 'Erro interno ao enviar email' }
        }
      },
    }

    // `users` API: resolves ids of USER/CREATOR fields into { _id, name, email }.
    // Runs on the host (outside the VM), with access to the User model (system connection).
    // `this` inside the object literal would be `UsersApi` itself; the facade
    // comes through the closure (`userService`, destructured at the top of build).
    //
    // Inside an environment only its members are visible accounts — the same rule
    // `GET /users/:_id` applies ("inside an environment only its members are
    // visible") and that `notification.service` already applies to the recipient. Without
    // it, `findManyByIds` answered for **any** account of the installation: a
    // table script, which any editor of that table writes, swept ids
    // and returned the name and e-mail of everyone — including those who never had
    // anything to do with the environment. `null` is the installation plan, where there
    // is no tie to check and the plan itself is already the whole installation.
    const visibleUserIds = async (list: string[]): Promise<string[]> => {
      const memberIds = await currentPlaneMembers()
      if (!memberIds) return list

      const members = new Set(memberIds)
      return list.filter((id) => members.has(id))
    }

    const users: UsersApi = {
      async resolve(ids: SandboxUserRef): Promise<SandboxUser[]> {
        const list = await visibleUserIds(normalizeUserIds(ids))
        if (list.length === 0) return []
        try {
          const found = await userService.listActiveViews(list)

          return found.map((user) => ({
            _id: String(user._id),
            name: String(user.name ?? ''),
            email: String(user.email ?? ''),
          }))
        } catch (error: unknown) {
          logger.error({ err: error }, 'Erro na função users.resolve:')
          return []
        }
      },

      async emails(ids: SandboxUserRef): Promise<string[]> {
        const resolved = await users.resolve(ids)
        return Array.from(
          new Set(
            resolved
              .map((user) => user.email.trim().toLowerCase())
              .filter(Boolean),
          ),
        )
      },
    }

    // `notify` API: creates in-app notifications (one per user) + socket.
    //
    // The author comes from the **current execution** and never from the payload: the
    // former `input.actorUserId ?? context.userId` let the script sign the
    // notification as the environment administrator, and `notification.service`
    // does not check the actor against anyone. The `action` target goes through
    // `isSafeHref` because it becomes a clickable link on the client, and `javascript:`
    // clicks.
    const notify: NotifyApi = {
      async send(input): Promise<{ success: boolean; recipients: number }> {
        try {
          const userIds = normalizeUserIds(input?.userIds)
          if (userIds.length === 0) return { success: true, recipients: 0 }
          if (!input?.title) {
            return { success: false, recipients: 0 }
          }

          if (userIds.length > NOTIFY_MAX_RECIPIENTS) {
            pushLog(
              `[WARN] notify.send ignorado: ${userIds.length} destinatários, ` +
                `e o teto por chamada é ${NOTIFY_MAX_RECIPIENTS}`,
            )
            return { success: false, recipients: 0 }
          }

          const verdict = await rateLimit.consume(
            NOTIFY_QUOTA,
            TenantScope.planeKey(TenantScope.currentWorkspaceId()),
          )
          if (!verdict.allowed) {
            pushLog(
              '[WARN] notify.send ignorado: cota de notificação do ambiente esgotada',
            )
            return { success: false, recipients: 0 }
          }

          let action = input.action ?? null
          if (action && !isSafeHref(String(action.href ?? ''))) action = null
          const script: {
            body: ParamMessage | null
            action: NotifyAction
          } = { body: null, action: null }
          if (input.body) script.body = I18nText.untranslated(input.body)
          if (action) {
            let label: ParamMessage | null = null
            if (action.label) label = I18nText.untranslated(action.label)
            script.action = { ...action, label }
          }

          const records = await notificationService.notify({
            userIds,
            type:
              Object.values(NOTIFICATION_TYPE).find((t) => t === input.type) ??
              NOTIFICATION_TYPE.GENERIC,
            // Script text: goes out as it came, in all three languages.
            title: I18nText.untranslated(String(input.title)),
            body: script.body,
            action: script.action,
            source: input.source ?? null,
            actorUserId: context.userId ?? null,
          })

          return { success: true, recipients: records.length }
        } catch (error: unknown) {
          logger.error({ err: error }, 'Erro na função notify.send:')
          return { success: false, recipients: 0 }
        }
      },
    }

    // API `utils`
    const utils: UtilsApi = {
      today: (): Date => dateService.today(),
      now: (): Date => dateService.now(),
      formatDate: (date: Date, format?: string): string =>
        dateService.format(date, format),
      sha256: (text: string): string =>
        createHash('sha256').update(text).digest('hex'),
      uuid: (): string => identifier.generate(),
    }

    // `console` with the intercepted log
    const stringifyArg = (a: unknown): string => {
      let text: string
      if (typeof a !== 'object' || a === null) text = String(a)
      else {
        try {
          text = JSON.stringify(a)
        } catch {
          // A circular structure (or BigInt) makes stringify throw. A user
          // `console.log` cannot bring down the whole script.
          // eslint-disable-next-line @typescript-eslint/no-base-to-string -- fallback on purpose: without JSON, the log shows the default text of the object
          text = String(a)
        }
      }

      // Cuts **per argument**, before the `join`: the `pushLog` cap limits the
      // entry that stays stored, but without this cut a `console.log` of 200
      // 1 MB arguments would still build the 200 MB string on the host only to
      // truncate it afterwards.
      return truncateLogEntry(text)
    }
    const interceptedConsole = {
      log: (...args: unknown[]): void => {
        pushLog(args.map(stringifyArg).join(' '))
      },
      warn: (...args: unknown[]): void => {
        pushLog('[WARN] ' + args.map(stringifyArg).join(' '))
      },
      error: (...args: unknown[]): void => {
        pushLog('[ERROR] ' + args.map(stringifyArg).join(' '))
      },
    }

    // The sandbox with all the APIs.
    //
    // The builtins (`JSON`, `Date`, `Object`, `Promise`, ...) no longer go in
    // here: injected from the host, they were references of the host realm, and
    // `Object.constructor` was the process `Function`. The isolate already has its
    // own, from its own realm.
    const sandbox: SandboxGlobals = {
      // API
      field,
      context: contextApi,
      email,
      users,
      notify,
      utils,

      // Console interceptado
      console: interceptedConsole,
    }

    return sandbox
  }
}
