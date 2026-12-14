import type {
  ExecutionError,
  ExecutionResult,
  SandboxGlobals,
} from '#services/script-execution/script-execution.contract'

/**
 * Execution of user code in an isolated Node VM, in a process of its own
 * (`backend-fastify.md` §13 item 2). No access to require, fs, network or
 * process globals; only what the sandbox exposes.
 */
export abstract class VmRunnerContract {
  /** Runs the code in the sandbox context, with a time cap. */
  abstract run(
    code: string,
    sandbox: SandboxGlobals,
    timeout?: number,
  ): Promise<ExecutionResult>

  /** Compiles without executing. `null` when the syntax is correct. */
  abstract validateSyntax(code: string): Promise<ExecutionError | null>

  /** Ends the sandbox process. Called by the API shutdown. */
  abstract stop(): Promise<void>
}

/**
 * Message contract between the API and the sandbox process (`bin/vm-child.ts`).
 *
 * Two channels. The IPC channel (`process.send`) carries everything that can
 * wait: the run order, the end of the run and the calls of the **async** sandbox
 * APIs (`email.send`, `notify.send`, `users.resolve`), which go back to the API
 * because they need the request context (tenant, actor). The fd
 * `VM_SYNC_FD` carries the calls of the **sync** APIs (`field.get`, `utils.now`,
 * `console.log`): the isolate cannot wait for a promise there, so the child
 * blocks on a request and reply frame (4 bytes of length + `v8.serialize`).
 */
export const VM_SYNC_FD = 4

/** Return of an API call, already in the format that crosses the boundary. */
export type BridgeResult =
  { ok: true; value: unknown } | { ok: false; message: string }

/** One sandbox API as the child needs to rebuild it: data by copy, functions by name. */
export type SandboxApiPlan = {
  name: string
  data: Record<string, unknown>
  sync: string[]
  async: string[]
}

export type VmRunMessage = {
  type: 'run'
  id: number
  code: string
  timeout: number
  apis: SandboxApiPlan[]
}

export type VmValidateMessage = { type: 'validate'; id: number; code: string }

export type VmCallResultMessage = {
  type: 'call-result'
  callId: number
  result: BridgeResult
}

/** API -> child. */
export type VmParentMessage =
  VmRunMessage | VmValidateMessage | VmCallResultMessage

/** Async API call of a run. */
export type VmCallMessage = {
  type: 'call'
  id: number
  callId: number
  api: string
  member: string
  args: unknown[]
}

/** End of a run or of a syntax check; `error` is `null` on success. */
export type VmDoneMessage = {
  type: 'done'
  id: number
  error: ExecutionError | null
}

/** Child -> API, on the IPC channel. */
export type VmChildMessage = VmCallMessage | VmDoneMessage

/** Sync API call, child -> API, on `VM_SYNC_FD`. The reply is a `BridgeResult`. */
export type VmSyncRequest = {
  id: number
  api: string
  member: string
  args: unknown[]
}
