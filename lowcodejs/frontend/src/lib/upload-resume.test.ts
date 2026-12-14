import { describe, expect, it } from 'vitest'

import { resumeKey } from './upload-resume'

describe('resumeKey', () => {
  it('the same file with and without a fixed name are different resumes', () => {
    const file = new File(['x'], 'logo.png', { lastModified: 1 })
    expect(resumeKey(file, 'logo-small')).not.toBe(resumeKey(file))
  })
})
