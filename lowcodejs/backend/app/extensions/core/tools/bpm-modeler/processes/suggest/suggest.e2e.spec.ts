import supertest from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { LlmCompletion } from '#services/llm-completion/llm-completion.contract'
import { LlmCompletionFake } from '#services/llm-completion/llm-completion.fake'
import LlmCompletionService from '#services/llm-completion/llm-completion.service'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import {
  BPM,
  createBrokenProcess,
  createOtherModeler,
  createProcess,
  expectUniformNotFound,
  flowXml,
  MISSING_PROCESS_ID,
  resetBpm,
} from '#tests/bpm-fixtures'
import { provisionTable } from '#tests/table-api-fixtures'

/**
 * The AI suggestion in the API suite (TOOL-04). The provider is the external
 * boundary: the cases that need an answer swap the real completion for
 * `LlmCompletionFake`, never the network. The answer is filtered (unknown
 * elements, free text and a table outside the requester's catalogue are
 * dropped); the assistant off is 422; a provider failure is 502; an answer
 * that is not the JSON asked for is 422; XML that is not BPMN is 422; a
 * missing process and the process of another account answer the same 404.
 */
describe('E2E BPM Modeler Suggest', () => {
  beforeEach(async () => {
    await resetBpm()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  function suggest(cookies: string[], id: string): supertest.Test {
    return supertest(kernel.server)
      .post(`${BPM}/${id}/suggest`)
      .set('Cookie', cookies)
  }

  /** Answers every completion with `answer`, through the project's fake. */
  function fakeLlm(answer: LlmCompletion): LlmCompletionFake {
    const fake = new LlmCompletionFake(answer)
    vi.spyOn(LlmCompletionService.prototype, 'complete').mockImplementation(
      (input) => fake.complete(input),
    )
    return fake
  }

  it('returns the filtered suggestion, without the tables the requester cannot see', async () => {
    const owner = await createAuthenticatedUser()
    const hidden = await provisionTable(owner.cookies, 'Privada')
    const modeler = await createOtherModeler()
    const id = await createProcess(
      modeler.cookies,
      'Compras',
      flowXml('Solicitar'),
    )
    const answer = JSON.stringify({
      rows: [
        {
          bpmnId: 'Task_1',
          enabled: true,
          config: {
            tableId: hidden._id,
            action: 'add',
            formSchema: { components: [] },
          },
        },
        { bpmnId: 'Svc_1', enabled: true, config: { kind: 'notify' } },
        { bpmnId: 'Ghost_1', enabled: true },
      ],
    })
    const fake = fakeLlm({
      kind: 'text',
      text: `Segue o mapeamento:\n\`\`\`json\n${answer}\n\`\`\``,
    })

    const response = await suggest(modeler.cookies, id)

    expect(response.statusCode).toBe(200)
    expect(response.body.rows).toEqual([
      { bpmnId: 'Task_1', enabled: true, config: { action: 'add' } },
      { bpmnId: 'Svc_1', enabled: true, config: { kind: 'notify' } },
    ])
    expect(fake.asked).toHaveLength(1)
    expect(fake.asked[0]?.user).toContain('Solicitar')
    expect(fake.asked[0]?.user).not.toContain(hidden._id)
  })

  it('AI suggestion answers 422 when the assistant is off', async () => {
    const { cookies } = await createAuthenticatedUser()
    const id = await createProcess(cookies, 'IA', flowXml('Tarefa'))

    const response = await suggest(cookies, id)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('AI_NOT_CONFIGURED')
  })

  it('a provider failure is 502; an answer that is not the JSON asked for is 422', async () => {
    const { cookies } = await createAuthenticatedUser()
    const id = await createProcess(cookies, 'IA', flowXml('Tarefa'))

    fakeLlm({ kind: 'failed' })
    const failed = await suggest(cookies, id)
    vi.restoreAllMocks()
    fakeLlm({ kind: 'text', text: 'nao sei mapear isso' })
    const garbled = await suggest(cookies, id)

    expect(`${failed.statusCode} ${failed.body.code}`).toBe(
      '502 LLM_REQUEST_FAILED',
    )
    expect(`${garbled.statusCode} ${garbled.body.code}`).toBe(
      '422 LLM_INVALID_RESPONSE',
    )
  })

  it('suggest over XML that is not BPMN is 422 without asking the provider', async () => {
    const { cookies } = await createAuthenticatedUser()
    const broken = await createBrokenProcess(
      cookies,
      'Xml Ruim',
      'isto nao e bpmn',
    )
    const fake = fakeLlm({ kind: 'text', text: '{"rows":[]}' })

    const response = await suggest(cookies, broken)

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '422 BPM_XML_INVALID',
    )
    expect(fake.asked).toEqual([])
  })

  it('a missing id and the process of another account answer the same 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const other = await createOtherModeler()
    const id = await createProcess(cookies, 'Do Dono', flowXml('Tarefa'))
    const fake = fakeLlm({ kind: 'text', text: '{"rows":[]}' })

    expectUniformNotFound(
      await suggest(cookies, MISSING_PROCESS_ID),
      await suggest(other.cookies, id),
    )
    expect(fake.asked).toEqual([])
  })
})
