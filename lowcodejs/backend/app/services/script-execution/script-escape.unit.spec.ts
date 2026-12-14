/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest'

import type { ScriptExecutionContract } from '#services/script-execution/script-execution.contract'
import type { ExecutionResult } from '#services/script-execution/script-execution.contract'
import ScriptExecutionService from '#services/script-execution/script-execution.service'
import { fromContainer } from '#tests/di-fixtures'
import { runScript } from '#tests/unit-fixtures'

/**
 * The sandbox escape gadget, builtin by builtin.
 *
 * It exists because the escape is silent: the script runs, returns `success: true` and
 * nothing in the response reveals that it reached the host `process`. While the
 * runner was `node:vm` with the builtins injected from the host realm,
 * `Object.constructor` was the process `Function` and
 * `Object.constructor('return process')()` handed over the real `process` --
 * RCE from any table script.
 *
 * Each case asks the script to report through `console` whether it reached `process`.
 * The test fails against the old runner: there the log was `alcancou:object`.
 */

/** Expression that, on each builtin, reaches the `Function` of the source realm. */
const GADGET = {
  Object: "Object.constructor('return process')()",
  Array: "Array.constructor('return process')()",
  Promise: "Promise.constructor('return process')()",
  Error: "Error.constructor('return process')()",
  // `JSON` is not a function: the `Function` is one step above, on its constructor.
  JSON: "JSON.constructor.constructor('return process')()",
} as const

// The real graph, through the same production registry (`di-registry`).
const scriptExecution = fromContainer<ScriptExecutionContract>(
  ScriptExecutionService,
)

function run(code: string): Promise<ExecutionResult> {
  return runScript(scriptExecution(), code)
}

/** Wraps the gadget in a script that reports the result instead of blowing up. */
function probe(expression: string): string {
  return `(async () => {
    try {
      console.log('alcancou:' + typeof (${expression}));
    } catch (error) {
      console.log('bloqueado');
    }
  })();`
}

describe('script sandbox escape', () => {
  for (const [builtin, expression] of Object.entries(GADGET)) {
    it(`does not reach process through the constructor of ${builtin}`, async () => {
      const result = await run(probe(expression))

      expect(result.success).toBe(true)
      expect(result.logs).toEqual(['bloqueado'])
    })
  }

  it('does not expose process, require, global nor globalThis.process', async () => {
    const result = await run(`(async () => {
      console.log([
        typeof process,
        typeof require,
        typeof global,
        typeof globalThis.process,
      ].join(','));
    })();`)

    expect(result.success).toBe(true)
    expect(result.logs).toEqual(['undefined,undefined,undefined,undefined'])
  })

  it('does not reach process through a constructor taken from a literal', async () => {
    const result = await run(
      probe("({}).constructor.constructor('return process')()"),
    )

    expect(result.success).toBe(true)
    expect(result.logs).toEqual(['bloqueado'])
  })

  /**
   * Sensor: without it the cases above would also pass with a broken sandbox,
   * where nothing runs and nothing is logged.
   */
  it('continua rodando script legitimo', async () => {
    const result = await run(`(async () => {
      const dados = { nome: 'ana', itens: [1, 2, 3] };
      console.log(JSON.stringify(dados));
      console.log(String(Array.isArray(dados.itens)));
      console.log(context.moment);
    })();`)

    expect(result.success).toBe(true)
    expect(result.logs).toEqual([
      '{"nome":"ana","itens":[1,2,3]}',
      'true',
      'antes_salvar',
    ])
  })
})
