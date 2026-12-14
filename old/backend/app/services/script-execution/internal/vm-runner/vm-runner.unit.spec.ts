/// <reference types="vite/client" />
import { AsyncLocalStorage } from 'node:async_hooks'
import { execFileSync } from 'node:child_process'

import { afterAll, describe, expect, it } from 'vitest'

import SandboxGlobalsService from '#services/script-execution/internal/sandbox-globals/sandbox-globals.service'
import IsolatedVmRunnerService, {
  MAX_CONCURRENT_ISOLATES,
} from '#services/script-execution/internal/vm-runner/vm-runner.service'
import type {
  SandboxGlobals,
  ScriptEmailResult,
} from '#services/script-execution/script-execution.contract'
import { fromContainer } from '#tests/di-fixtures'

/**
 * Every execution created its own 128 MB isolate with no ceiling, so a burst
 * of writes with a `beforeSave` script (public form, CSV import row by row)
 * stacked isolates until the process fell. Past the ceiling an execution waits
 * for a slot instead.
 */
const builder = fromContainer<SandboxGlobalsService>(SandboxGlobalsService)

/** Real sandbox whose `email.send` holds the isolate busy for a while. */
function sandboxHoldingFor(
  holdMs: number,
  probe: { inFlight: number; peak: number },
): SandboxGlobals {
  const base = builder().build({
    doc: {},
    tableSlug: 'tabela-de-teste',
    fields: [],
    context: { userAction: 'novo_registro', executionMoment: 'antes_salvar' },
    logs: [],
  })

  return {
    ...base,
    email: {
      send: async (): Promise<ScriptEmailResult> => {
        probe.inFlight += 1
        probe.peak = Math.max(probe.peak, probe.inFlight)
        await new Promise((resolve) => setTimeout(resolve, holdMs))
        probe.inFlight -= 1
        return { success: true, message: 'ok' }
      },
      sendTemplate: base.email.sendTemplate.bind(base.email),
    },
  }
}

const HOLDING_SCRIPT = `(async () => {
  await email.send(['a@b.c'], 'subject', 'body');
})();`

describe('vm runner > concurrent isolates', () => {
  it('never holds more isolates than the ceiling, and runs every queued script', async () => {
    const runner = new IsolatedVmRunnerService()
    const probe = { inFlight: 0, peak: 0 }
    const sandbox = sandboxHoldingFor(150, probe)
    const total = MAX_CONCURRENT_ISOLATES + 4

    const results = await Promise.all(
      Array.from({ length: total }, () =>
        runner.run(HOLDING_SCRIPT, sandbox, 5_000),
      ),
    )

    expect(results.every((result) => result.success)).toBe(true)
    expect(probe.peak).toBeLessThanOrEqual(MAX_CONCURRENT_ISOLATES)
    expect(probe.inFlight).toBe(0)
  })

  it('frees the slot of a script that fails', async () => {
    const runner = new IsolatedVmRunnerService()
    const probe = { inFlight: 0, peak: 0 }
    const sandbox = sandboxHoldingFor(1, probe)

    const failures = await Promise.all(
      Array.from({ length: MAX_CONCURRENT_ISOLATES + 1 }, () =>
        runner.run('(async () => { throw new TypeError("x") })();', sandbox),
      ),
    )
    const after = await runner.run(HOLDING_SCRIPT, sandbox, 5_000)

    expect(failures.every((result) => !result.success)).toBe(true)
    expect(after.success).toBe(true)
  })
})

/**
 * Nothing of `isolated-vm` is reachable from the user script: no `Reference`,
 * `Callback` or `ExternalCopy` object, and no slot left on the global. Each host
 * API reaches the script as a plain isolate function that only copies arguments
 * and result (`backend-fastify.md` §13 item 2; `_doc-lib/isolated-vm.md`,
 * security section).
 */
describe('vm runner > what the script can reach', () => {
  it('publishes each API as a plain function and leaves no bridge object on the global', async () => {
    const runner = new IsolatedVmRunnerService()
    const seen: string[] = []
    const base = builder().build({
      doc: {},
      tableSlug: 'tabela-de-teste',
      fields: [],
      context: {
        userAction: 'novo_registro',
        executionMoment: 'antes_salvar',
      },
      logs: [],
    })
    const sandbox: SandboxGlobals = {
      ...base,
      console: {
        log: (text: unknown): void => {
          seen.push(String(text))
        },
        warn: (): void => undefined,
        error: (): void => undefined,
      },
      email: {
        send: async (to: ReadonlyArray<string>): Promise<ScriptEmailResult> => {
          seen.push(String(to[0]))
          return { success: true, message: 'ok' }
        },
        sendTemplate: base.email.sendTemplate.bind(base.email),
      },
    }

    const result = await runner.run(
      `(async () => {
        console.log(String(console.log));
        await email.send([String(email.send)], 'subject', 'body');
        console.log(JSON.stringify(
          Object.getOwnPropertyNames(globalThis).filter((name) =>
            /^(__lcjs.*|ivm|Reference|Callback|ExternalCopy)$/.test(name))
        ));
      })();`,
      sandbox,
    )

    expect(result.success).toBe(true)
    const [now, later, leftovers] = seen
    // A bridge object prints as native code; a plain function prints its source.
    expect(now).not.toContain('[native code]')
    expect(later).not.toContain('[native code]')
    expect(leftovers).toBe('[]')
  })
})

/** Pids of the sandbox processes this test process forked. */
function sandboxPids(): string[] {
  try {
    const out = execFileSync(
      'pgrep',
      ['-P', String(process.pid), '-f', 'vm-child'],
      { encoding: 'utf-8' },
    )
    return out.split('\n').filter(Boolean)
  } catch {
    // `pgrep` exits 1 when nothing matches.
    return []
  }
}

function plainSandbox(overrides: Partial<SandboxGlobals> = {}): SandboxGlobals {
  const base = builder().build({
    doc: { nome: 'Ana' },
    tableSlug: 'tabela-de-teste',
    fields: [{ slug: 'nome', type: 'TEXT_SHORT', name: 'Nome' }],
    context: { userAction: 'novo_registro', executionMoment: 'antes_salvar' },
    logs: [],
  })
  return { ...base, ...overrides }
}

/**
 * The isolate lives in a process of its own (`backend-fastify.md` §13 item 2):
 * the API process never loads `isolated-vm`, and a death of the sandbox is an
 * error of that one script.
 */
describe('vm runner > sandbox process', () => {
  const runner = new IsolatedVmRunnerService()
  afterAll(async () => {
    await runner.stop()
  })

  it('runs the script in another process', async () => {
    const result = await runner.run('(async () => {})();', plainSandbox())

    expect(result.success).toBe(true)
    expect(sandboxPids().length).toBeGreaterThan(0)
  })

  it('answers the sync APIs from the API process, with copied values', async () => {
    const seen: string[] = []
    const doc = { nome: 'Ana' }
    const base = plainSandbox()
    const sandbox = plainSandbox({
      field: {
        ...base.field,
        get: () => doc.nome,
        set: (_slug: string, value) => {
          if (typeof value === 'string') doc.nome = value
        },
      },
      console: {
        log: (text: unknown): void => {
          seen.push(String(text))
        },
        warn: (): void => undefined,
        error: (): void => undefined,
      },
    })

    const result = await runner.run(
      `(async () => {
        field.set('nome', field.get('nome') + '!');
        console.log(utils.now() instanceof Date);
        console.log(field.get('nome'));
      })();`,
      sandbox,
    )

    expect(result.success).toBe(true)
    expect(doc.nome).toBe('Ana!')
    expect(seen).toEqual(['true', 'Ana!'])
  })

  it('runs the async APIs in the request context of the run', async () => {
    const store = new AsyncLocalStorage<string>()
    const seen: Array<string | undefined> = []
    const base = plainSandbox()
    const sandbox = plainSandbox({
      email: {
        send: async () => {
          await new Promise((resolve) => setTimeout(resolve, 5))
          seen.push(store.getStore())
          return { success: true, message: 'ok' }
        },
        sendTemplate: base.email.sendTemplate.bind(base.email),
      },
    })

    const [first, second] = await Promise.all([
      store.run('tenant-a', () =>
        runner.run(
          "(async () => { await email.send([], 's', 'b') })();",
          sandbox,
        ),
      ),
      store.run('tenant-b', () =>
        runner.run(
          "(async () => { await email.send([], 's', 'b') })();",
          sandbox,
        ),
      ),
    ])

    expect(first.success && second.success).toBe(true)
    expect(seen.sort()).toEqual(['tenant-a', 'tenant-b'])
  })

  it('hands a host failure to the script as an error it can catch', async () => {
    const seen: string[] = []
    const base = plainSandbox()
    const sandbox = plainSandbox({
      email: {
        send: async () => {
          throw new Error('smtp fora')
        },
        sendTemplate: base.email.sendTemplate.bind(base.email),
      },
      console: {
        log: (text: unknown): void => {
          seen.push(String(text))
        },
        warn: (): void => undefined,
        error: (): void => undefined,
      },
    })

    const result = await runner.run(
      `(async () => {
        try { await email.send([], 's', 'b') } catch (e) { console.log(e.message) }
      })();`,
      sandbox,
    )

    expect(result.success).toBe(true)
    expect(seen).toEqual(['smtp fora'])
  })

  it('reports a script that blows the isolate memory and keeps serving', async () => {
    const blown = await runner.run(
      '(async () => { const a = []; for (;;) a.push(new Array(1e6).fill(1)) })();',
      plainSandbox(),
      20_000,
    )
    const after = await runner.run('(async () => {})();', plainSandbox())

    expect(blown.success).toBe(false)
    expect(blown.error?.type).toBe('runtime')
    expect(after.success).toBe(true)
  })

  it('answers the runtime error when the sandbox process dies, and starts another', async () => {
    const base = plainSandbox()
    const killer = plainSandbox({
      email: {
        send: async () => {
          execFileSync('pkill', [
            '-9',
            '-P',
            String(process.pid),
            '-f',
            'vm-child',
          ])
          await new Promise((resolve) => setTimeout(resolve, 2_000))
          return { success: true, message: 'ok' }
        },
        sendTemplate: base.email.sendTemplate.bind(base.email),
      },
    })

    const died = await runner.run(HOLDING_SCRIPT, killer, 10_000)
    const after = await runner.run('(async () => {})();', plainSandbox())

    expect(died.success).toBe(false)
    expect(died.error?.type).toBe('runtime')
    expect(after.success).toBe(true)
  })

  it('validates the syntax without running', async () => {
    expect(await runner.validateSyntax('(async () => {})();')).toBeNull()

    const broken = await runner.validateSyntax('(async () => { let = })();')
    expect(broken?.type).toBe('syntax')
  })

  it('ends the sandbox process on stop and starts another on demand', async () => {
    await runner.run('(async () => {})();', plainSandbox())
    const before = sandboxPids().length
    await runner.stop()
    expect(sandboxPids()).toHaveLength(before - 1)

    const result = await runner.run('(async () => {})();', plainSandbox())
    expect(result.success).toBe(true)
  })
})
