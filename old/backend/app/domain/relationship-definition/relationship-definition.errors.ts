/**
 * What a relationship definition refuses, as domain facts: no HTTP status, no
 * screen text. Each transition returns only its own facts, so each action
 * translates (and documents) only what it can answer (`domain.md` §2).
 */

/** Neither end is the route table, the one the table middleware authorized. */
export type RelationshipDefinitionEndpointError = {
  readonly code: 'RELATIONSHIP_ENDPOINT_MISMATCH'
}

export type RelationshipDefinitionError = RelationshipDefinitionEndpointError
