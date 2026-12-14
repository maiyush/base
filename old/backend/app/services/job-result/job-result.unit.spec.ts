import { describe, expect, it } from 'vitest'

import { JobResultContract } from './job-result.contract'
import { JobResultFake } from './job-result.fake'

describe('JobResultFake', () => {
  it('honors the contract: it is a JobResultContract', () => {
    expect(new JobResultFake()).toBeInstanceOf(JobResultContract)
  })

  it('reads the final event by namespace and job, and null without it', async () => {
    const results = new JobResultFake()
    const event = { kind: 'completed', event: { imported: 3 } } as const

    await results.save('csv-import', 'job-1', event, 60_000)

    expect(await results.read('csv-import', 'job-1')).toEqual(event)
    expect(await results.read('file-batch', 'job-1')).toBeNull()
    expect(await results.read('csv-import', 'job-2')).toBeNull()
  })
})
