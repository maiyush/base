/**
 * Sandbox process: the only place where `isolated-vm` runs (`backend-fastify.md`
 * §13 item 2: isolate outside the HTTP server process). Forked by
 * `IsolatedVmRunnerService`; it holds no database connection, no ENV and no
 * request context. What the sandbox APIs need from the API (the async ones,
 * which depend on tenant and actor) comes back to it by message.
 *
 * Self-contained on purpose: no runtime import from `#` aliases (only types),
 * and no syntax that needs a transform (parameter property, enum), so it starts
 * with or without the dev loader. Message contract: `vm-runner.contract.ts`.
 * Docs: _doc-lib/nodejs.md#api/child_process
 * (https://nodejs.org/docs/latest-v24.x/api/child_process.html), fork + stdio.
 */
import { readSync, writeSync } from 'node:fs'
import { deserialize, serialize } from 'node:v8'

import ivm from 'isolated-vm'

import type {
  BridgeResult,
  SandboxApiPlan,
  VmChildMessage,
  VmParentMessage,
  VmRunMessage,
  VmSyncRequest,
} from '#services/script-execution/internal/vm-runner/vm-runner.contract'
import type { ExecutionError } from '#services/script-execution/script-execution.contract'

const SCRIPT_FILENAME = 'user-script.js'

/**
 * Isolate heap cap, in MB. Explicit per execution: the isolate blows up alone
 * and the script dies with a runtime error; the API is not even in this process.
 */
const MEMORY_LIMIT_MB = 128

/** The argument and return of an async API cross copied. */
const APPLY_OPTIONS = {
  arguments: { copy: true },
  result: { copy: true, promise: true },
}

/**
 * Bootstrap prefix, run with `evalClosure`: the handles arrive as the arguments
 * `$0`, `$1`, ... of the closure, never as a global, so there is no `Reference`,
 * `Callback` or `ExternalCopy` on the isolate global for the user script to find
 * (`backend-fastify.md` §13 item 2). `link` turns the `Reference` of an async API
 * into a plain isolate function, which returns a promise and rethrows the host
 * failure; `wrap` does the same for the `Callback` of a sync one.
 */
const BOOTSTRAP_PREFIX = `
  const g = globalThis;
  const options = ${JSON.stringify(APPLY_OPTIONS)};
  const wrap = (callback) => (...args) => callback(...args);
  const link = (reference) => (...args) =>
    reference.apply(undefined, args, options).then((result) => {
      if (result.ok) return result.value;
      throw new Error(result.message);
    });
`

const RUNTIME_ERROR_NAMES = new Set([
  'TypeError',
  'ReferenceError',
  'RangeError',
])

/** What the isolate threw, turned into the `ExecutionError` the API answers with. */
class VmErrors {
  /** Line/column of the user script, read from the stack or the message. */
  private static parseInfo(error: Error): Partial<ExecutionError> {
    const result: Partial<ExecutionError> = { message: error.message }

    const pattern = /user-script\.js:(\d+):(\d+)/
    const [, line, column] =
      error.stack?.match(pattern) ?? error.message.match(pattern) ?? []

    if (line && column) {
      result.line = parseInt(line, 10)
      result.column = parseInt(column, 10)
    }

    return result
  }

  /** Normalizes what the isolate threw into an Error. */
  private static toError(thrown: unknown): Error {
    if (thrown instanceof Error) return thrown

    if (
      typeof thrown === 'object' &&
      thrown !== null &&
      'message' in thrown &&
      'name' in thrown
    ) {
      const error = new Error(String(thrown.message))
      error.name = String(thrown.name)
      if ('stack' in thrown) error.stack = String(thrown.stack)
      return error
    }

    return new Error(String(thrown))
  }

  private static typeOf(error: Error): ExecutionError['type'] {
    const message = error.message.toLowerCase()

    if (message.includes('script execution timed out')) return 'timeout'

    // `memoryLimit` overflow: isolated-vm discards the isolate and rejects the
    // execution. For the script it is a runtime error.
    if (message.includes('memory limit')) return 'runtime'

    // The error is born in the isolate realm, so `instanceof` seen from here is
    // always false; the classification goes by `name`.
    if (
      error.name === 'SyntaxError' ||
      message.includes('unexpected token') ||
      message.includes('unexpected identifier') ||
      message.includes('invalid or unexpected token')
    ) {
      return 'syntax'
    }

    if (RUNTIME_ERROR_NAMES.has(error.name)) return 'runtime'

    return 'unknown'
  }

  static execution(thrown: unknown): ExecutionError {
    const error = VmErrors.toError(thrown)
    const info = VmErrors.parseInfo(error)

    return {
      type: VmErrors.typeOf(error),
      message: info.message ?? error.message ?? 'Unknown error',
      line: info.line,
      column: info.column,
    }
  }

  static syntax(thrown: unknown): ExecutionError {
    const error = VmErrors.toError(thrown)
    const info = VmErrors.parseInfo(error)

    return {
      type: 'syntax',
      message: info.message ?? error.message ?? 'Syntax error',
      line: info.line,
      column: info.column,
    }
  }

  /** The pipe to the API is non-blocking until it has data: try again. */
  static isRetryable(error: unknown): boolean {
    return error instanceof Error && 'code' in error && error.code === 'EAGAIN'
  }
}

/** The link with the API: the sync channel (blocking) and the async one (IPC). */
class ApiLink {
  private readonly syncFd: number
  private nextCall = 0
  private readonly waiting = new Map<number, (result: BridgeResult) => void>()

  constructor(syncFd: number) {
    this.syncFd = syncFd
  }

  /** Blocks the process until the API answers; the isolate waits with it. */
  callSync(request: VmSyncRequest): BridgeResult {
    this.writeFrame(serialize(request))
    const reply: unknown = deserialize(this.readFrame())
    return this.toBridgeResult(reply)
  }

  /** The API runs the call in the request context and answers by message. */
  callAsync(
    id: number,
    api: string,
    member: string,
    args: unknown[],
  ): Promise<BridgeResult> {
    this.nextCall += 1
    const callId = this.nextCall

    return new Promise<BridgeResult>((resolve) => {
      this.waiting.set(callId, resolve)
      this.send({ type: 'call', id, callId, api, member, args })
    })
  }

  answer(callId: number, result: BridgeResult): void {
    this.waiting.get(callId)?.(result)
    this.waiting.delete(callId)
  }

  send(message: VmChildMessage): void {
    process.send?.(message)
  }

  private toBridgeResult(reply: unknown): BridgeResult {
    if (typeof reply === 'object' && reply !== null && 'ok' in reply) {
      if (reply.ok === true && 'value' in reply) {
        return { ok: true, value: reply.value }
      }
      if ('message' in reply) {
        return { ok: false, message: String(reply.message) }
      }
    }
    return { ok: false, message: 'Invalid reply from the API' }
  }

  private writeFrame(body: Buffer): void {
    const frame = Buffer.alloc(4 + body.length)
    frame.writeUInt32BE(body.length, 0)
    body.copy(frame, 4)

    let offset = 0
    while (offset < frame.length) {
      try {
        offset += writeSync(this.syncFd, frame, offset)
      } catch (error: unknown) {
        if (!VmErrors.isRetryable(error)) throw error
      }
    }
  }

  private readExactly(size: number): Buffer {
    const buffer = Buffer.alloc(size)
    let offset = 0
    while (offset < size) {
      try {
        const read = readSync(this.syncFd, buffer, offset, size - offset, null)
        // The API closed its end: nothing left to serve.
        if (read === 0) process.exit(1)
        offset += read
      } catch (error: unknown) {
        if (!VmErrors.isRetryable(error)) throw error
      }
    }
    return buffer
  }

  private readFrame(): Buffer {
    return this.readExactly(this.readExactly(4).readUInt32BE(0))
  }
}

class VmChild {
  private readonly link: ApiLink

  constructor(link: ApiLink) {
    this.link = link
  }

  /** The API sends only the shapes of `VmParentMessage`; anything else is ignored. */
  static isParentMessage(value: unknown): value is VmParentMessage {
    if (typeof value !== 'object' || value === null || !('type' in value)) {
      return false
    }
    return (
      value.type === 'run' ||
      value.type === 'validate' ||
      value.type === 'call-result'
    )
  }

  /** A dispose that never throws: the isolate may already have died by itself. */
  private disposeQuietly(isolate: ivm.Isolate): void {
    if (isolate.isDisposed) return

    try {
      isolate.dispose()
    } catch {
      // Race with isolated-vm itself; nothing to undo here.
    }
  }

  /** Publishes the sandbox APIs on the isolate global. */
  private async bridge(
    context: ivm.Context,
    id: number,
    apis: SandboxApiPlan[],
  ): Promise<void> {
    const handed: unknown[] = []
    const lines: string[] = []

    /** Queues a value for the closure and names the argument it arrives as. */
    const hand = (value: unknown): string => {
      handed.push(value)
      return `$${handed.length - 1}`
    }

    for (const api of apis) {
      const members: string[] = []

      for (const member of api.sync) {
        const callback = new ivm.Callback(
          (...args: unknown[]): unknown => {
            const result = this.link.callSync({
              id,
              api: api.name,
              member,
              args,
            })
            if (!result.ok) throw new Error(result.message)
            return result.value
          },
          { sync: true },
        )
        members.push(`${JSON.stringify(member)}: wrap(${hand(callback)})`)
      }

      for (const member of api.async) {
        // The failure is a value, never a rejection: isolated-vm delivers the
        // rejection to the isolate but also lets it escape here as
        // `unhandledRejection`.
        const reference = new ivm.Reference(
          (...args: unknown[]): Promise<BridgeResult> =>
            this.link.callAsync(id, api.name, member, args),
        )
        members.push(`${JSON.stringify(member)}: link(${hand(reference)})`)
      }

      lines.push(
        `  g[${JSON.stringify(api.name)}] = Object.freeze(Object.assign(` +
          `${hand(api.data)}, { ${members.join(', ')} }));`,
      )
    }

    // `copy` only affects the plain data: the `Callback` and the `Reference` are
    // transferable and cross as they are.
    await context.evalClosure(BOOTSTRAP_PREFIX + lines.join('\n'), handed, {
      arguments: { copy: true },
    })
  }

  private async run(message: VmRunMessage): Promise<ExecutionError | null> {
    const { id, code, timeout, apis } = message
    const isolate = new ivm.Isolate({ memoryLimit: MEMORY_LIMIT_MB })

    // The isolated-vm `timeout` counts execution inside the isolate. While the
    // script waits for an API -- an SMTP that does not answer, for example -- the
    // isolate is idle and the cap never expires. The watchdog discards the
    // isolate and the pending execution drops out.
    let expired = false
    const watchdog = setTimeout(() => {
      expired = true
      this.disposeQuietly(isolate)
    }, timeout)

    try {
      const context = await isolate.createContext()
      await this.bridge(context, id, apis)

      // The code comes in IIFE format: `(async () => { ... })();`. With
      // `promise: true` isolated-vm awaits the returned promise, so a
      // rejection no longer escapes as success.
      const script = await isolate.compileScript(code, {
        filename: SCRIPT_FILENAME,
      })
      await script.run(context, { timeout, promise: true })

      return null
    } catch (error: unknown) {
      if (expired) {
        return { type: 'timeout', message: 'Script execution timed out.' }
      }
      return VmErrors.execution(error)
    } finally {
      clearTimeout(watchdog)
      this.disposeQuietly(isolate)
    }
  }

  private validate(code: string): ExecutionError | null {
    const isolate = new ivm.Isolate({ memoryLimit: MEMORY_LIMIT_MB })

    try {
      isolate.compileScriptSync(code, { filename: SCRIPT_FILENAME })
      return null
    } catch (error: unknown) {
      return VmErrors.syntax(error)
    } finally {
      this.disposeQuietly(isolate)
    }
  }

  async handle(message: VmParentMessage): Promise<void> {
    if (message.type === 'call-result') {
      this.link.answer(message.callId, message.result)
      return
    }
    if (message.type === 'validate') {
      this.link.send({
        type: 'done',
        id: message.id,
        error: this.validate(message.code),
      })
      return
    }

    const error = await this.run(message)
    this.link.send({ type: 'done', id: message.id, error })
  }
}

// The sync fd number arrives as the first argument (`VM_SYNC_FD` of the contract).
const child = new VmChild(new ApiLink(Number(process.argv[2])))

process.on('message', (message: unknown) => {
  if (!VmChild.isParentMessage(message)) return
  void child.handle(message)
})

// The API went away (shutdown or crash): the sandbox has nobody to serve.
process.on('disconnect', () => {
  process.exit(0)
})
