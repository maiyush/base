/**
 * What the state of an extension in a workspace refuses, as domain facts
 * (`domain.md` §2). One type per transition.
 */
export type ExtensionSwitchError =
  | { readonly code: 'EXTENSION_UNAVAILABLE' }
  | { readonly code: 'EXTENSION_HAS_TABLE_BINDING' }

export type ExtensionScopeError = {
  readonly code: 'TABLE_SCOPE_ALL_NOT_SUPPORTED'
}

export type ExtensionWorkspaceStateError =
  ExtensionSwitchError | ExtensionScopeError
