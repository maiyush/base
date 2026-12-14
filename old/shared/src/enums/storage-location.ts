/** Where a file lives: local filesystem or S3-compatible. */
export const STORAGE_LOCATION = {
  LOCAL: 'local',
  S3: 's3',
} as const

export type StorageLocation =
  (typeof STORAGE_LOCATION)[keyof typeof STORAGE_LOCATION]

export const STORAGE_LOCATIONS: ReadonlyArray<StorageLocation> =
  Object.values(STORAGE_LOCATION)
