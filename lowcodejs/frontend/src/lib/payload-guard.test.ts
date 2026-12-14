import { describe, expect, it } from 'vitest'

import { shapeGuard } from './payload-guard'

type Progress = {
  job_id: string
  processed: number
  current: string | null
  note?: string
  done: boolean
  items: Array<string>
}

const isProgress = shapeGuard<Progress>({
  job_id: 'string',
  processed: 'number',
  current: 'string|null',
  note: 'string?',
  done: 'boolean',
  items: 'array',
})

const valid = {
  job_id: 'j1',
  processed: 3,
  current: null,
  done: false,
  items: [],
}

describe('shapeGuard', () => {
  it('accepts the payload with the type shape, with an absent optional and a null nullable', () => {
    expect(isProgress(valid)).toBe(true)
    expect(isProgress({ ...valid, note: 'x', current: 'a.csv' })).toBe(true)
  })

  it('rejects a field of the wrong type, a missing required field and a non-object', () => {
    expect(isProgress({ ...valid, processed: '3' })).toBe(false)
    expect(isProgress({ ...valid, processed: Number.NaN })).toBe(false)
    expect(isProgress({ ...valid, current: undefined })).toBe(false)
    expect(isProgress({ ...valid, items: {} })).toBe(false)
    expect(isProgress(null)).toBe(false)
    expect(isProgress('progress')).toBe(false)
  })
})
