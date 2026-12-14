import { describe, expect, it } from 'vitest'

import type { ScriptExecutionInput } from './script-execution.contract'
import { ScriptExecutionContract } from './script-execution.contract'
import { ScriptExecutionFake } from './script-execution.fake'

const INPUT: ScriptExecutionInput = {
  code: 'field.set("total", 1)',
  doc: {},
  tableSlug: 'pedidos',
  fields: [],
  context: { userAction: 'novo_registro', executionMoment: 'antes_salvar' },
}

describe('ScriptExecutionFake', () => {
  it('honors the contract: it is a ScriptExecutionContract', () => {
    expect(new ScriptExecutionFake()).toBeInstanceOf(ScriptExecutionContract)
  })

  it('does not run code: keeps the call and answers success', async () => {
    const scripts = new ScriptExecutionFake()

    const result = await scripts.execute(INPUT)

    expect(result).toEqual({ success: true, logs: [] })
    expect(scripts.executed).toEqual([INPUT])
    expect(INPUT.doc).toEqual({})
  })

  it('answers the failure the spec set', async () => {
    const scripts = new ScriptExecutionFake({
      success: false,
      error: { type: 'timeout', message: 'tempo esgotado' },
      logs: [],
    })

    const result = await scripts.execute(INPUT)

    expect(result.error?.type).toBe('timeout')
  })
})
