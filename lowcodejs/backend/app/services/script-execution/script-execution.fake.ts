import type {
  ExecutionResult,
  ScriptExecutionInput,
} from './script-execution.contract'
import { ScriptExecutionContract } from './script-execution.contract'

const SUCCESS: ExecutionResult = { success: true, logs: [] }

/**
 * The sandbox without `isolated-vm`, for unit specs of a caller (`domain.md`
 * §10): no code runs. Each call lands in `executed` and gets the result the
 * spec set, by default a success with no logs. The sandbox itself is proven
 * against the real runner (`internal/vm-runner`).
 */
export class ScriptExecutionFake extends ScriptExecutionContract {
  readonly executed: ScriptExecutionInput[] = []

  constructor(private readonly result: ExecutionResult = SUCCESS) {
    super()
  }

  execute(input: ScriptExecutionInput): Promise<ExecutionResult> {
    this.executed.push(input)
    return Promise.resolve(this.result)
  }
}
