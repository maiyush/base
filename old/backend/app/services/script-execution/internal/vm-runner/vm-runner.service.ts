import { AsyncLocalStorage } from 'node:async_hooks'
import { fork } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { Socket } from 'node:net'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deserialize, serialize } from 'node:v8'

import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ObjectIds } from '#repositories/shared/object-id'
import type {
  ExecutionError,
  ExecutionResult,
  SandboxGlobals,
} from '#services/script-execution/script-execution.contract'

import { VM_SYNC_FD, VmRunnerContract } from './vm-runner.contract'
import type {
  BridgeResult,
  SandboxApiPlan,
  VmCallMessage,
  VmChildMessage,
  VmParentMessage,
  VmSyncRequest,
} from './vm-runner.contract'

const DEFAULT_TIMEOUT = 5000

/**
 * Isolates alive at the same time in the sandbox process. Each one reserves up to
 * 128 MB of heap outside the V8 heap of the process, and one was born per execution
 * without any cap: a burst of writes with `beforeSave` (public form, CSV import row
 * by row) added up isolates until it brought down the process. What goes past the
 * cap waits its turn; the script time only counts after it gets in.
 */
export const MAX_CONCURRENT_ISOLATES = 8

/**
 * Margin over the script timeout before the API gives up on the sandbox process.
 * The watchdog lives in the child; when the child itself does not answer (stuck
 * in native code), the API kills it and answers the timeout.
 */
const HARD_TIMEOUT_GRACE_MS = 2000

/** Heap of the sandbox process itself; the isolates have their own cap. */
const CHILD_HEAP_MB = 128

/** How long the child has to leave on `stop()` before the SIGKILL. */
const STOP_GRACE_MS = 2000

/** Recursion cap when flattening a value; cuts circular structures. */
const MAX_PLAIN_DEPTH = 8

const CHILD_EXTENSION = extname(fileURLToPath(import.meta.url))
const CHILD_ENTRY = fileURLToPath(
  new URL(`../../../../../bin/vm-child${CHILD_EXTENSION}`, import.meta.url),
)

const PROCESS_ENDED: ExecutionError = {
  type: 'runtime',
  message: 'Script execution aborted: the sandbox process ended.',
}

type Callable = (...args: unknown[]) => unknown

/** A run in flight: what the child may call, in which context, and how it ends. */
type Execution = {
  readonly child: ChildProcess
  readonly calls: Map<string, Callable>
  /** The request context (tenant, actor) the run was started in. */
  readonly snapshot: ReturnType<typeof AsyncLocalStorage.snapshot>
  readonly finish: (error: ExecutionError | null) => void
}

/**
 * User script runner over `isolated-vm`, in a process of its own
 * (`bin/vm-child.ts`, `backend-fastify.md` §13 item 2).
 *
 * The isolate no longer lives in the HTTP process: a native crash or an
 * out-of-memory in it takes down only the child, which the next run starts
 * again. The sandbox APIs stay here, built by `SandboxGlobalsService` with the
 * request context: the child asks by message and this service runs the call
 * inside the context captured when `run` started (the `AsyncLocalStorage` snapshot,
 * which carries the tenant), and answers with the value copied. Message
 * contract and the two channels: `vm-runner.contract.ts`.
 *
 * Docs: _doc-lib/nodejs.md#api/child_process
 * (https://nodejs.org/docs/latest-v24.x/api/child_process.html): `fork`, `stdio`
 * with `'ipc'` and one extra `'pipe'`, `serialization: 'advanced'`.
 */
@Service()
export default class IsolatedVmRunnerService implements VmRunnerContract {
  /** Executions with a live isolate now. */
  private running = 0

  /** Who is waiting for a slot, in arrival order. */
  private readonly waiting: Array<() => void> = []

  private child: ChildProcess | null = null
  private nextId = 0
  private readonly executions = new Map<number, Execution>()
  private readonly validations = new Map<
    number,
    { child: ChildProcess; done: (error: ExecutionError | null) => void }
  >()

  /** Gets in when there is a slot; otherwise waits for the next one to free up. */
  private async acquireSlot(): Promise<void> {
    if (this.running < MAX_CONCURRENT_ISOLATES) {
      this.running += 1
      return
    }
    await new Promise<void>((resolve) => {
      this.waiting.push(resolve)
    })
  }

  /** The slot passes straight to the next in the queue; without a queue, it is left over. */
  private releaseSlot(): void {
    const next = this.waiting.shift()
    if (next) {
      next()
      return
    }
    this.running -= 1
  }

  private isCallable(value: unknown): value is Callable {
    return typeof value === 'function'
  }

  /** Sandbox API object; the host builtins, if any, are ignored. */
  private isApi(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null
  }

  /**
   * An API declared `async`: it goes to the child as an async call (a message
   * and a promise). The others are answered while the isolate waits.
   */
  private isAsync(value: Callable): boolean {
    return value.constructor.name === 'AsyncFunction'
  }

  /** An object with `toObject()` (legacy) becomes a plain object; the rest passes straight. */
  private unwrap(value: object): object {
    if (!('toObject' in value)) return value

    const convert = value.toObject
    if (typeof convert !== 'function') return value

    const plain: unknown = convert.call(value)
    if (typeof plain === 'object' && plain !== null) return plain

    return value
  }

  /**
   * Makes the value copyable across the process boundary. The serializer does
   * not cross functions, and would send an `ObjectId` as its internal buffer --
   * the script always read the hex.
   */
  private toPlain(value: unknown, depth: number = 0): unknown {
    if (value === null || value === undefined) return null
    if (typeof value === 'function' || typeof value === 'symbol') return null
    if (typeof value === 'bigint') return String(value)
    if (typeof value !== 'object') return value
    if (depth >= MAX_PLAIN_DEPTH) return null
    if (value instanceof Date) return value
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return value
    if (Array.isArray(value)) {
      return value.map((item) => this.toPlain(item, depth + 1))
    }
    if ('toHexString' in value) return ObjectIds.idOfOrNull(value)

    const plain: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(this.unwrap(value))) {
      plain[key] = this.toPlain(item, depth + 1)
    }

    return plain
  }

  private messageOf(error: unknown): string {
    if (error instanceof Error) return error.message
    return String(error)
  }

  /** What the child sees of the sandbox: data by copy, functions by name. */
  private plan(sandbox: SandboxGlobals): {
    apis: SandboxApiPlan[]
    calls: Map<string, Callable>
  } {
    const apis: SandboxApiPlan[] = []
    const calls = new Map<string, Callable>()

    for (const [name, api] of Object.entries(sandbox)) {
      if (!this.isApi(api)) continue

      const entry: SandboxApiPlan = { name, data: {}, sync: [], async: [] }

      for (const [key, value] of Object.entries(api)) {
        if (!this.isCallable(value)) {
          entry.data[key] = this.toPlain(value)
          continue
        }

        calls.set(`${name}.${key}`, value)
        if (this.isAsync(value)) entry.async.push(key)
        else entry.sync.push(key)
      }

      apis.push(entry)
    }

    return { apis, calls }
  }

  /** Async call: the host failure becomes a value, not a loose rejection. */
  private async settle(fn: Callable, args: unknown[]): Promise<BridgeResult> {
    try {
      return { ok: true, value: this.toPlain(await fn(...args)) }
    } catch (error: unknown) {
      return { ok: false, message: this.messageOf(error) }
    }
  }

  /** Sync call: the return crosses copied, a throw crosses as a message. */
  private settleSync(fn: Callable, args: unknown[]): BridgeResult {
    try {
      return { ok: true, value: this.toPlain(fn(...args)) }
    } catch (error: unknown) {
      return { ok: false, message: this.messageOf(error) }
    }
  }

  /** Flags of the child: ours, and the loader the API itself was started with. */
  private childExecArgv(): string[] {
    const inherited = process.execArgv.filter(
      (arg) => !arg.startsWith('--watch') && !arg.startsWith('--inspect'),
    )
    // `isolated-vm` requires the flag from Node 20 on (_doc-lib/isolated-vm.md#requirements).
    return [
      ...inherited,
      '--no-node-snapshot',
      `--max-old-space-size=${CHILD_HEAP_MB}`,
    ]
  }

  /** The live sandbox process; forks it on the first need and after a death. */
  private ensureChild(): ChildProcess {
    if (this.child?.connected) return this.child

    // No ENV: the sandbox process holds no secret to leak (`env: {}`).
    const child = fork(CHILD_ENTRY, [String(VM_SYNC_FD)], {
      env: {},
      execArgv: this.childExecArgv(),
      serialization: 'advanced',
      stdio: ['ignore', 'inherit', 'inherit', 'ipc', 'pipe'],
    })
    this.child = child

    child.on('message', (message: unknown) => {
      if (this.isChildMessage(message)) this.onMessage(child, message)
    })
    child.on('error', (error) => {
      logger.error({ err: error }, '[vm-runner] Erro no processo do sandbox:')
    })
    child.once('exit', (code, signal) => {
      this.onExit(child, code, signal)
    })

    const sync = child.stdio[VM_SYNC_FD]
    if (sync instanceof Socket) {
      this.serveSync(child, sync)
      sync.unref()
    }

    // The sandbox must not hold the API process open: a run in flight does, through
    // its hard timer.
    child.unref()
    child.channel?.unref()

    return child
  }

  /**
   * Reads the sync requests (frames of 4 bytes of length + `v8.serialize`) and
   * answers them. The chunks are joined once per frame, not once per chunk: a
   * frame of a few MB arrives in pieces of 64 KB.
   */
  private serveSync(child: ChildProcess, socket: Socket): void {
    let chunks: Buffer[] = []
    let length = 0
    let expected: number | null = null

    socket.on('error', () => undefined)
    socket.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
      length += chunk.length

      for (;;) {
        if (expected === null) {
          if (length < 4) return
          const joined = Buffer.concat(chunks)
          expected = joined.readUInt32BE(0)
          chunks = [joined.subarray(4)]
          length -= 4
        }
        if (length < expected) return

        const joined = Buffer.concat(chunks)
        const frame = joined.subarray(0, expected)
        const rest = joined.subarray(expected)
        chunks = [rest]
        length = rest.length
        expected = null
        this.answerSync(socket, deserialize(frame))
      }
    })
    child.once('exit', () => {
      socket.destroy()
    })
  }

  private isSyncRequest(value: unknown): value is VmSyncRequest {
    return (
      typeof value === 'object' &&
      value !== null &&
      'id' in value &&
      typeof value.id === 'number' &&
      'api' in value &&
      typeof value.api === 'string' &&
      'member' in value &&
      typeof value.member === 'string' &&
      'args' in value &&
      Array.isArray(value.args)
    )
  }

  private answerSync(socket: Socket, request: unknown): void {
    let reply: BridgeResult = {
      ok: false,
      message: 'Invalid request from the sandbox',
    }

    if (this.isSyncRequest(request)) {
      const execution = this.executions.get(request.id)
      const fn = execution?.calls.get(`${request.api}.${request.member}`)
      reply = { ok: false, message: 'Script execution is over' }
      if (execution && fn) {
        reply = execution.snapshot(() => this.settleSync(fn, request.args))
      }
    }

    const body = serialize(reply)
    const header = Buffer.alloc(4)
    header.writeUInt32BE(body.length, 0)
    socket.write(Buffer.concat([header, body]))
  }

  private isChildMessage(value: unknown): value is VmChildMessage {
    return (
      typeof value === 'object' &&
      value !== null &&
      'type' in value &&
      (value.type === 'call' || value.type === 'done')
    )
  }

  private onMessage(child: ChildProcess, message: VmChildMessage): void {
    if (message.type === 'call') {
      void this.answerAsync(child, message)
      return
    }

    const validation = this.validations.get(message.id)
    if (validation) {
      this.validations.delete(message.id)
      validation.done(message.error)
      return
    }
    this.executions.get(message.id)?.finish(message.error)
  }

  private async answerAsync(
    child: ChildProcess,
    message: VmCallMessage,
  ): Promise<void> {
    const execution = this.executions.get(message.id)
    const fn = execution?.calls.get(`${message.api}.${message.member}`)

    let result: BridgeResult = {
      ok: false,
      message: 'Script execution is over',
    }
    if (execution && fn) {
      result = await execution.snapshot(() => this.settle(fn, message.args))
    }

    if (!child.connected) return
    this.send(child, {
      type: 'call-result',
      callId: message.callId,
      result,
    })
  }

  private send(child: ChildProcess, message: VmParentMessage): void {
    child.send(message, (error) => {
      if (error) {
        logger.error(
          { err: error },
          '[vm-runner] Falha ao falar com o sandbox:',
        )
      }
    })
  }

  /** The child died (crash, out of memory, kill): every run waiting on it ends. */
  private onExit(
    child: ChildProcess,
    code: number | null,
    signal: ChildProcess['signalCode'],
  ): void {
    if (this.child === child) this.child = null

    // Only what was running on this child: a newer one may already be up.
    const executions = [...this.executions.values()].filter(
      (execution) => execution.child === child,
    )
    const validations = [...this.validations].filter(
      ([, validation]) => validation.child === child,
    )

    if (executions.length + validations.length > 0) {
      logger.error(
        { code, signal, pending: executions.length + validations.length },
        '[vm-runner] Processo do sandbox encerrou com execucao em andamento:',
      )
    }

    for (const execution of executions) execution.finish(PROCESS_ENDED)
    for (const [id, validation] of validations) {
      this.validations.delete(id)
      validation.done(PROCESS_ENDED)
    }
  }

  async run(
    code: string,
    sandbox: SandboxGlobals,
    timeout: number = DEFAULT_TIMEOUT,
  ): Promise<ExecutionResult> {
    const logs: string[] = []

    if (!code || code.trim() === '') return { success: true, logs }

    await this.acquireSlot()
    try {
      return await this.runInChild(code, sandbox, timeout, logs)
    } finally {
      this.releaseSlot()
    }
  }

  private runInChild(
    code: string,
    sandbox: SandboxGlobals,
    timeout: number,
    logs: string[],
  ): Promise<ExecutionResult> {
    this.nextId += 1
    const id = this.nextId
    const { apis, calls } = this.plan(sandbox)

    return new Promise<ExecutionResult>((resolve) => {
      let child: ChildProcess
      try {
        child = this.ensureChild()
      } catch (error: unknown) {
        logger.error({ err: error }, '[vm-runner] Falha ao iniciar o sandbox:')
        resolve({ success: false, error: PROCESS_ENDED, logs })
        return
      }

      const hard = setTimeout(() => {
        finish({ type: 'timeout', message: 'Script execution timed out.' })
        child.kill('SIGKILL')
      }, timeout + HARD_TIMEOUT_GRACE_MS)

      const finish = (error: ExecutionError | null): void => {
        clearTimeout(hard)
        if (!this.executions.delete(id)) return
        if (error) resolve({ success: false, error, logs })
        else resolve({ success: true, logs })
      }

      this.executions.set(id, {
        child,
        calls,
        snapshot: AsyncLocalStorage.snapshot(),
        finish,
      })
      this.send(child, { type: 'run', id, code, timeout, apis })
    })
  }

  async validateSyntax(code: string): Promise<ExecutionError | null> {
    if (!code || code.trim() === '') return null

    this.nextId += 1
    const id = this.nextId

    return new Promise<ExecutionError | null>((resolve) => {
      try {
        const child = this.ensureChild()
        this.validations.set(id, { child, done: resolve })
        this.send(child, { type: 'validate', id, code })
      } catch (error: unknown) {
        logger.error({ err: error }, '[vm-runner] Falha ao iniciar o sandbox:')
        this.validations.delete(id)
        resolve(PROCESS_ENDED)
      }
    })
  }

  /** API shutdown: the sandbox process leaves with it. */
  async stop(): Promise<void> {
    const child = this.child
    if (!child || child.exitCode !== null || child.signalCode !== null) return

    await new Promise<void>((resolve) => {
      const force = setTimeout(() => {
        child.kill('SIGKILL')
      }, STOP_GRACE_MS)
      child.once('exit', () => {
        clearTimeout(force)
        resolve()
      })
      child.kill('SIGTERM')
    })
  }
}
