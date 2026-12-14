/// <reference types="vite/client" />
import type { Notification, User } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { UserFactory } from '#database/factories/user.factory'
import { UserRepository } from '#repositories/user/user.repository'
import { MailContract } from '#services/mail/mail.contract'
import { MailFake } from '#services/mail/mail.fake'
import type { NotifyPayload } from '#services/notification/notification.service'
import NotificationService from '#services/notification/notification.service'
import { RateLimitContract } from '#services/rate-limit/rate-limit.contract'
import { RateLimitFake } from '#services/rate-limit/rate-limit.fake'
import SandboxGlobalsService from '#services/script-execution/internal/sandbox-globals/sandbox-globals.service'
import type { ScriptDocument } from '#services/script-execution/script-execution.contract'
import type {
  ExecutionResult,
  FieldDefinition,
} from '#services/script-execution/script-execution.contract'
import ScriptExecutionService from '#services/script-execution/script-execution.service'
import WorkspaceService from '#services/workspace/workspace.service'
import { provide, useContainer } from '#tests/di-fixtures'
import { itemAt } from '#tests/item-fixtures'

/**
 * The **authority** the user script reaches through the sandbox bridges.
 *
 * No case here is an isolate escape — that is `script-escape.unit.spec.ts`, and
 * it still holds. What these cases cover is the other side: a host resource the
 * isolate `memoryLimit` does not account for and an API bridge that runs
 * with the process authority.
 *
 * Against the code before the fix they all fail: the log grew without a cap, the
 * `email.send` delivered to any address, `field.set` wrote `creator`
 * and `notify.send` signed with whatever `actorUserId` the script sent.
 */

const MEMBER_EMAIL = 'membro@ambiente.test'
const OUTSIDER_EMAIL = 'alvo@fora.test'

/** Fake notification: keeps the payload as the sandbox built it. */
class FakeNotification {
  readonly payloads: NotifyPayload[] = []

  async notify(payload: NotifyPayload): Promise<Notification[]> {
    this.payloads.push(payload)
    return []
  }
}

/**
 * Fake environment: a single member. It is what defines the e-mail allowlist and
 * which accounts `users.resolve` sees. `members = null` is the installation
 * plan, where there is no tie to check. No script exercises the
 * rest of `WorkspaceService`.
 */
class FakeWorkspace {
  members: string[] | null = ['membro-1']

  async currentPlaneMemberIds(): Promise<string[] | null> {
    return this.members
  }
}

/**
 * Fake account: returns one account per requested id, so the spec can see
 * **which** ids reached the service. `membro-1` is the only one in the environment.
 */
const fakeUser = {
  async listActiveViews(ids: ReadonlyArray<string>): Promise<User[]> {
    return ids.map((id) => {
      let email = `${id}@fora.test`
      if (id === 'membro-1') email = MEMBER_EMAIL

      return UserFactory.makeUser({ _id: id, name: `Conta ${id}`, email })
    })
  },
}

const workspace = new FakeWorkspace()

let email: MailFake
let notification: FakeNotification
let rateLimit: RateLimitFake
let scriptExecution: ScriptExecutionService

// The rest of the graph (field, slug, date, identifier, runner) is the real one, through the
// same production registry (`di-registry`).
beforeAll(async () => {
  await useContainer()
})

beforeEach(() => {
  workspace.members = ['membro-1']
  email = new MailFake()
  notification = new FakeNotification()
  rateLimit = new RateLimitFake()

  const sandboxGlobals = configureServiceTest({
    service: SandboxGlobalsService,
    mocks: [
      provide(MailContract, email),
      provide(NotificationService, notification),
      provide(UserRepository, fakeUser),
      provide(WorkspaceService, workspace),
      provide(RateLimitContract, rateLimit),
    ],
  })

  scriptExecution = configureServiceTest({
    service: ScriptExecutionService,
    mocks: [provide(SandboxGlobalsService, sandboxGlobals)],
  })
})

type RunOptions = {
  doc?: ScriptDocument
  fields?: FieldDefinition[]
  userId?: string
}

function run(code: string, options: RunOptions = {}): Promise<ExecutionResult> {
  return scriptExecution.execute({
    code,
    doc: options.doc ?? {},
    tableSlug: 'tabela-de-teste',
    fields: options.fields ?? [],
    context: {
      userAction: 'novo_registro',
      executionMoment: 'antes_salvar',
      userId: options.userId,
    },
  })
}

const TEXT_FIELD: FieldDefinition = {
  slug: 'nome',
  type: 'TEXT_SHORT',
  name: 'Nome',
}

describe('the script log buffer has a cap', () => {
  it('cuts by number of entries and signals the truncation', async () => {
    const result = await run(
      `(async () => { for (let i = 0; i < 5000; i++) console.log('linha ' + i); })();`,
    )

    expect(result.success).toBe(true)
    expect(result.logs.length).toBeLessThanOrEqual(201)
    expect(result.logs[result.logs.length - 1]).toContain('[LOG TRUNCADO]')
  })

  it('cuts the giant entry instead of keeping the megabyte on the host', async () => {
    const result = await run(
      `(async () => { console.log('A'.repeat(1000000)); })();`,
    )

    expect(result.success).toBe(true)
    expect(result.logs).toHaveLength(1)
    expect(itemAt(result.logs, 0).length).toBeLessThan(5000)
    expect(result.logs[0]).toContain('[entrada truncada]')
  })

  // Each of the 500 calls still copies the 1 MB argument across the isolate
  // boundary before the cut: ~2 s alone, past the 5 s default when the whole
  // unit suite runs in parallel. The assertion is the size, not the time.
  it(
    'keeps the accumulated log away from the heap: a 1 MB loop does not exceed 100 KB',
    {
      timeout: 30_000,
    },
    async () => {
      const result = await run(
        `(async () => { const s = 'A'.repeat(1000000); for (let i = 0; i < 500; i++) console.log(s); })();`,
      )

      expect(result.success).toBe(true)
      expect(result.logs.join('').length).toBeLessThan(100_000)
    },
  )
})

describe('email.send is not an open relay', () => {
  it('refuses a recipient that is not a member of the environment', async () => {
    const result = await run(
      `(async () => {
        const r = await email.send(['${OUTSIDER_EMAIL}'], 'Redefina sua senha', '<a href="https://phish/">clique</a>');
        console.log(JSON.stringify(r));
      })();`,
    )

    expect(result.success).toBe(true)
    expect(email.sent).toEqual([])
    expect(result.logs[0]).toContain('"success":false')
  })

  it('delivers to the environment member', async () => {
    const result = await run(
      `(async () => { await email.send(['${MEMBER_EMAIL}'], 'Assunto', '<b>corpo</b>'); })();`,
    )

    expect(result.success).toBe(true)
    expect(email.sent).toHaveLength(1)
    expect(itemAt(email.sent, 0).to).toEqual([MEMBER_EMAIL])
  })

  it('sendTemplate goes through the same allowlist', async () => {
    await run(
      `(async () => { await email.sendTemplate(['${OUTSIDER_EMAIL}'], 'Assunto', 'mensagem'); })();`,
    )

    expect(email.sent).toEqual([])
  })

  it('cota estourada bloqueia o envio', async () => {
    rateLimit.exhausted = true

    await run(
      `(async () => { await email.send(['${MEMBER_EMAIL}'], 'Assunto', 'corpo'); })();`,
    )

    expect(rateLimit.consumed).toHaveLength(1)
    expect(email.sent).toEqual([])
  })
})

describe('field.set only writes a declared data field', () => {
  it('ignores a forged native and preserves the declared field', async () => {
    const doc: ScriptDocument = {}

    const result = await run(
      `(async () => {
        field.set('creator', 'id-da-vitima');
        field.set('trashedAt', null);
        field.set('sharedRowSlug', 'link-roubado');
        field.set('status', 'PUBLISHED');
        field.set('nome', 'ana');
      })();`,
      { doc, fields: [TEXT_FIELD] },
    )

    expect(result.success).toBe(true)
    expect(doc.creator).toBeUndefined()
    expect(doc.trashedAt).toBeUndefined()
    expect(doc.sharedRowSlug).toBeUndefined()
    expect(doc.status).toBeUndefined()
    expect(doc.nome).toBe('ana')
  })

  it('ignores a key no field declares', async () => {
    const doc: ScriptDocument = {}

    await run(`(async () => { field.set('inventado', 'x'); })();`, {
      doc,
      fields: [TEXT_FIELD],
    })

    expect(doc.inventado).toBeUndefined()
  })

  it('refuses even when the table declares a field with a native slug', async () => {
    const doc: ScriptDocument = {}
    const creatorField: FieldDefinition = {
      slug: 'creator',
      type: 'CREATOR',
      name: 'Criador',
    }

    await run(`(async () => { field.set('creator', 'id-da-vitima'); })();`, {
      doc,
      fields: [creatorField],
    })

    expect(doc.creator).toBeUndefined()
  })

  it('the refusal shows in the log instead of vanishing silently', async () => {
    const result = await run(
      `(async () => { field.set('creator', 'id-da-vitima'); })();`,
      { doc: {}, fields: [TEXT_FIELD] },
    )

    expect(result.logs.join('\n')).toContain('field.set')
  })
})

describe('notify.send does not let the script forge the author', () => {
  it('the actor is that of the current execution, not that of the payload', async () => {
    await run(
      `(async () => {
        await notify.send({ userIds: ['outro'], title: 'Revise sua conta', actorUserId: 'id-do-admin' });
      })();`,
      { userId: 'autor-real' },
    )

    expect(notification.payloads).toHaveLength(1)
    expect(itemAt(notification.payloads, 0).actorUserId).toBe('autor-real')
  })

  it('discards a navigation target that runs on click', async () => {
    await run(
      `(async () => {
        await notify.send({
          userIds: ['outro'],
          title: 'oi',
          action: { type: 'url', href: 'javascript:alert(1)' },
        });
      })();`,
      { userId: 'autor-real' },
    )

    expect(itemAt(notification.payloads, 0).action).toBeNull()
  })

  it('refuses a list larger than the per-call cap, without silently cutting', async () => {
    const ids = Array.from({ length: 51 }, (_, i) => `user-${i}`)

    const result = await run(
      `(async () => {
        const r = await notify.send({ userIds: ${JSON.stringify(ids)}, title: 'oi' });
        console.log(JSON.stringify(r));
      })();`,
      { userId: 'autor-real' },
    )

    expect(notification.payloads).toEqual([])
    expect(rateLimit.consumed).toHaveLength(0)
    expect(result.logs.join('\n')).toContain('teto por chamada')
  })

  it('the recipients cap lets the list at the limit through', async () => {
    const ids = Array.from({ length: 50 }, (_, i) => `user-${i}`)

    await run(
      `(async () => { await notify.send({ userIds: ${JSON.stringify(ids)}, title: 'oi' }); })();`,
      { userId: 'autor-real' },
    )

    expect(notification.payloads).toHaveLength(1)
  })

  it('consumes the environment quota on each send', async () => {
    await run(
      `(async () => {
        await notify.send({ userIds: ['outro'], title: 'um' });
        await notify.send({ userIds: ['outro'], title: 'dois' });
      })();`,
      { userId: 'autor-real' },
    )

    expect(rateLimit.consumed).toHaveLength(2)
    expect(notification.payloads).toHaveLength(2)
  })

  it('an exceeded quota blocks the notification', async () => {
    rateLimit.exhausted = true

    const result = await run(
      `(async () => {
        const r = await notify.send({ userIds: ['outro'], title: 'oi' });
        console.log(JSON.stringify(r));
      })();`,
      { userId: 'autor-real' },
    )

    expect(rateLimit.consumed).toHaveLength(1)
    expect(notification.payloads).toEqual([])
    expect(result.logs.join('\n')).toContain('Cota'.toLowerCase())
  })

  it('preserves a legitimate http target', async () => {
    await run(
      `(async () => {
        await notify.send({
          userIds: ['outro'],
          title: 'oi',
          action: { type: 'url', href: 'https://exemplo.test/registro' },
        });
      })();`,
      { userId: 'autor-real' },
    )

    expect(itemAt(notification.payloads, 0).action?.href).toBe(
      'https://exemplo.test/registro',
    )
  })
})

/**
 * `users.resolve` called `findManyByIds` with the raw script list: a table
 * `beforeSave`, which any editor of that table writes, swept
 * ids and returned the name and e-mail of **any** account of the installation — including
 * those that never had anything to do with the environment. The same rule
 * `GET /users/:_id` and `notification.service` already apply now holds here.
 */
describe('users.resolve only sees accounts of the current plan', () => {
  it('discards the id that is not a member of the environment', async () => {
    const result = await run(
      `(async () => {
        const r = await users.resolve(['membro-1', 'estranho-9']);
        console.log(JSON.stringify(r.map((u) => u._id)));
      })();`,
    )

    expect(result.success).toBe(true)
    expect(result.logs[0]).toBe('["membro-1"]')
  })

  it('a list of only strangers comes back empty, without touching the service', async () => {
    const result = await run(
      `(async () => {
        const r = await users.resolve(['estranho-9', 'estranho-8']);
        console.log(JSON.stringify(r));
      })();`,
    )

    expect(result.logs[0]).toBe('[]')
  })

  it('users.emails follows the same cut', async () => {
    const result = await run(
      `(async () => {
        const r = await users.emails(['membro-1', 'estranho-9']);
        console.log(JSON.stringify(r));
      })();`,
    )

    expect(result.logs[0]).toBe(`["${MEMBER_EMAIL}"]`)
  })

  it('in the installation plan there is no tie to check and the whole list passes', async () => {
    workspace.members = null

    const result = await run(
      `(async () => {
        const r = await users.resolve(['conta-1', 'conta-2']);
        console.log(JSON.stringify(r.map((u) => u._id)));
      })();`,
    )

    expect(result.logs[0]).toBe('["conta-1","conta-2"]')
  })
})
