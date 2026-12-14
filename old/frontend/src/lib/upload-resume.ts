import { createIsomorphicFn } from '@tanstack/react-start'

import {
  readStoredJson,
  removeStored,
  storeKey,
  writeStoredJson,
} from '#/lib/local-store'
import { shapeGuard } from '#/lib/payload-guard'

/**
 * What survives a page reload. Without this, reloading in the middle of a
 * 15 GB upload would mean starting from zero, which is exactly what the
 * architecture exists to avoid.
 */
type ResumeState = {
  fileId: string
}

/** The stored value is outside data: only a string `fileId` resumes. */
const isResumeState = shapeGuard<ResumeState>({ fileId: 'string' })

/**
 * The resume key. It carries `staticName`: the same file sent as a logo
 * (fixed name at the destination) and as a regular attachment are two uploads, and without it the
 * second resumed the first; the logo went to the random name, or the attachment
 * overwrote the logo.
 */
export function resumeKey(file: File, staticName?: string): string {
  const base = storeKey(
    'upload-resume',
    `${file.name}|${file.size}|${file.lastModified}`,
  )
  if (!staticName) return base
  return `${base}|static:${staticName}`
}

export const readResume = createIsomorphicFn()
  .client((file: File, staticName?: string): ResumeState | null => {
    return readStoredJson(resumeKey(file, staticName), null, isResumeState)
  })
  .server((): ResumeState | null => null)

export const writeResume = createIsomorphicFn()
  .client((file: File, state: ResumeState, staticName?: string): void => {
    writeStoredJson(resumeKey(file, staticName), state)
  })
  .server((): void => {})

export const clearResume = createIsomorphicFn()
  .client((file: File, staticName?: string): void => {
    removeStored(resumeKey(file, staticName))
  })
  .server((): void => {})
