import { describe, expect, it } from 'vitest'

import type { JobProgress } from './generate-test-data.types'
import { GenerationJobRegistryContract } from './generation-job-registry.contract'
import { GenerationJobRegistryFake } from './generation-job-registry.fake'

const JOB: JobProgress = {
  status: 'pending',
  processed: 0,
  total: 10,
  error: null,
  owner: 'u-1',
  workspace: null,
}

describe('GenerationJobRegistryFake', () => {
  it('honours the contract: it is a GenerationJobRegistryContract', () => {
    expect(new GenerationJobRegistryFake()).toBeInstanceOf(
      GenerationJobRegistryContract,
    )
  })

  it('progress without status goes back to processing; complete closes at the total', async () => {
    const registry = new GenerationJobRegistryFake()
    await registry.setJob('j', JOB)

    await registry.updateProgress('j', 4)
    expect(await registry.getJob('j')).toMatchObject({
      processed: 4,
      status: 'processing',
    })

    await registry.completeJob('j')
    expect(await registry.getJob('j')).toMatchObject({
      processed: 10,
      status: 'completed',
    })
  })

  it('failJob keeps the sentence; an unknown job is not born from an update', async () => {
    const registry = new GenerationJobRegistryFake()
    await registry.setJob('j', JOB)

    await registry.failJob('j', 'quebrou')
    await registry.updateProgress('outro', 1)

    expect(await registry.getJob('j')).toMatchObject({
      status: 'failed',
      error: 'quebrou',
    })
    expect(await registry.getJob('outro')).toBeUndefined()
  })
})
