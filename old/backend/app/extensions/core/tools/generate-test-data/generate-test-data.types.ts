import type { GenerateTestDataGenerateValidator } from '@lowcodejs/shared'

import type { z } from '#core/validator'
export type GenerateTestDataPayload = z.infer<
  typeof GenerateTestDataGenerateValidator
>

export type JobProgress = {
  status: 'pending' | 'processing' | 'completed' | 'failed'
  processed: number
  total: number
  error: string | null
  /** Who fired it: only they query the progress. */
  owner: string
  /** Plane where the job was born (`null` = installation). */
  workspace: string | null
}

/** What `GET .../status/:jobId` returns to the job owner. */
export type JobStatusResponse = {
  jobId: string
  status: JobProgress['status']
  processed: number
  total: number
  percentage: number
  error: string | null
}
