export const RELATIONSHIP_ON_DELETE = {
  CASCADE: 'CASCADE',
  SET_NULL: 'SET_NULL',
  RESTRICT: 'RESTRICT',
} as const

export type RelationshipOnDelete =
  (typeof RELATIONSHIP_ON_DELETE)[keyof typeof RELATIONSHIP_ON_DELETE]

export const RELATIONSHIP_ON_DELETES: ReadonlyArray<RelationshipOnDelete> =
  Object.values(RELATIONSHIP_ON_DELETE)

/** The side of a relationship endpoint (the pivot). */
export const RELATIONSHIP_SIDE = {
  SOURCE: 'source',
  TARGET: 'target',
} as const

export type RelationshipSide =
  (typeof RELATIONSHIP_SIDE)[keyof typeof RELATIONSHIP_SIDE]

export const RELATIONSHIP_SIDES: ReadonlyArray<RelationshipSide> =
  Object.values(RELATIONSHIP_SIDE)
