export const ROW_STATUS = {
  DRAFT: 'draft',
  PUBLISHED: 'published',
} as const

export type RowStatus = (typeof ROW_STATUS)[keyof typeof ROW_STATUS]

export const ROW_STATUSES: ReadonlyArray<RowStatus> = Object.values(ROW_STATUS)

export const REACTION_TYPE = {
  LIKE: 'LIKE',
  UNLIKE: 'UNLIKE',
} as const

export type ReactionType = (typeof REACTION_TYPE)[keyof typeof REACTION_TYPE]

export const REACTION_TYPES: ReadonlyArray<ReactionType> =
  Object.values(REACTION_TYPE)
