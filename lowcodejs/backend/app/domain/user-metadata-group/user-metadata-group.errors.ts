/**
 * What a metadata group refuses, as domain facts: no HTTP status, no screen
 * text. Each transition returns only its own facts (`domain.md` §2).
 */
export type UserMetadataFieldAddError =
  | { readonly code: 'USER_METADATA_FIELD_TYPE_NOT_ALLOWED' }
  | { readonly code: 'USER_METADATA_FIELD_SLUG_TAKEN' }
  | { readonly code: 'USER_METADATA_FIELD_OPTIONS_INVALID' }
  | { readonly code: 'USER_METADATA_FIELD_RULE_NOT_ALLOWED' }

export type UserMetadataFieldEditError =
  | { readonly code: 'USER_METADATA_FIELD_NOT_FOUND' }
  | { readonly code: 'USER_METADATA_FIELD_OPTIONS_INVALID' }
  | { readonly code: 'USER_METADATA_FIELD_RULE_NOT_ALLOWED' }

export type UserMetadataFieldRemoveError = {
  readonly code: 'USER_METADATA_FIELD_NOT_FOUND'
}

export type UserMetadataGroupError =
  | UserMetadataFieldAddError
  | UserMetadataFieldEditError
  | UserMetadataFieldRemoveError
