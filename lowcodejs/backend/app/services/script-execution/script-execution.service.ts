import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorText } from '#exceptions/http.exception'
import SandboxGlobalsService from '#services/script-execution/internal/sandbox-globals/sandbox-globals.service'
import { VmRunnerContract } from '#services/script-execution/internal/vm-runner/vm-runner.contract'

import { ScriptExecutionContract } from './script-execution.contract'
import type { ScriptExecutionInput } from './script-execution.contract'
import type { ExecutionResult } from './script-execution.contract'

@Service()
export default class ScriptExecutionService extends ScriptExecutionContract {
  constructor(
    private readonly sandboxGlobals: SandboxGlobalsService,
    private readonly vmRunner: VmRunnerContract,
  ) {
    super()
  }

  async execute(input: ScriptExecutionInput): Promise<ExecutionResult> {
    const { code, doc, tableSlug, fields, context, timeout } = input

    // Empty code is valid (no-op).
    if (!code || code.trim() === '') return { success: true, logs: [] }

    // Buffer shared with the sandbox intercepted console.
    const logs: string[] = []

    try {
      const sandbox = this.sandboxGlobals.build({
        doc,
        tableSlug,
        fields,
        context,
        logs,
      })

      const result = await this.vmRunner.run(code, sandbox, timeout)
      result.logs = [...logs, ...result.logs]

      return result
    } catch (error: unknown) {
      logger.error({ err: error }, '[script-execution][error]:')
      const message = ErrorText.errorMessage(
        error,
        'Erro desconhecido na execução',
      )
      return { success: false, error: { type: 'unknown', message }, logs }
    }
  }
}
