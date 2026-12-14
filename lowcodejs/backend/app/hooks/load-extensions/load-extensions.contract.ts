/** `onReady` hook: loads the extension registry from the filesystem. */
export abstract class LoadExtensionsHookContract {
  abstract handle(): Promise<void>
}
