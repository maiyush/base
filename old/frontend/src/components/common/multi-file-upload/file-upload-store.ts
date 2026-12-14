import * as React from 'react'

import { useRequiredContext } from '#/hooks/use-required-context'

/**
 * `FileUpload` state: the external store (read by `useSyncExternalStore`) and
 * the two contexts the root provides to the subcomponents.
 */
const ROOT_NAME = 'FileUpload'

/**
 * Ref created once, with the value of `fn`. Through the `useState` initializer,
 * not `useRef(null)` + assignment: this way the type is born `RefObject<T>`,
 * without the `null` that would need a cast to remove.
 */
function useLazyRef<T>(fn: () => T): React.RefObject<T> {
  const [ref] = React.useState(() => ({ current: fn() }))
  return ref
}

type Direction = 'ltr' | 'rtl'

type FileState = {
  readonly file: File
  readonly progress: number
  readonly error?: string
  readonly status: 'idle' | 'uploading' | 'error' | 'success'
}

type StoreState = {
  readonly files: Map<File, FileState>
  readonly dragOver: boolean
  readonly invalid: boolean
}

type StoreAction =
  | { readonly type: 'ADD_FILES'; readonly files: ReadonlyArray<File> }
  | { readonly type: 'SET_FILES'; readonly files: ReadonlyArray<File> }
  | {
      readonly type: 'SET_PROGRESS'
      readonly file: File
      readonly progress: number
      /** Batched to the next frame (`requestAnimationFrame`) by the upload callback. */
      readonly late?: boolean
    }
  | { readonly type: 'SET_SUCCESS'; readonly file: File }
  | { readonly type: 'SET_ERROR'; readonly file: File; readonly error: string }
  | { readonly type: 'REMOVE_FILE'; readonly file: File }
  | { readonly type: 'SET_DRAG_OVER'; readonly dragOver: boolean }
  | { readonly type: 'SET_INVALID'; readonly invalid: boolean }
  | { readonly type: 'CLEAR' }

type FileUploadStore = {
  readonly getState: () => StoreState
  readonly dispatch: (action: StoreAction) => void
  readonly subscribe: (listener: () => void) => () => boolean
}

/**
 * The file matches `accept` (mimetype, `type/*` or `.extension`), case
 * insensitive: `FOTO.JPG` was rejected with `.jpg` configured, and an uppercase
 * extension is what a phone camera writes.
 */
function matchesAccept(
  file: File,
  acceptTypes: ReadonlyArray<string>,
): boolean {
  const fileType = file.type.toLowerCase()
  const fileExtension = `.${file.name.split('.').pop() ?? ''}`.toLowerCase()

  return acceptTypes.some((raw) => {
    const type = raw.toLowerCase()
    return (
      type === fileType ||
      type === fileExtension ||
      (type.includes('/*') && fileType.startsWith(type.replace('/*', '/')))
    )
  })
}

function createStore(
  listeners: Set<() => void>,
  files: Map<File, FileState>,
  urlCache: WeakMap<File, string>,
  invalid: boolean,
  onValueChange?: (files: Array<File>) => void,
): FileUploadStore {
  let state: StoreState = {
    files,
    dragOver: false,
    invalid: invalid,
  }

  // The preview URL (`createObjectURL`) of the file leaving the list.
  function revokePreviewUrl(file: File): void {
    const cachedUrl = urlCache.get(file)
    if (!cachedUrl) return
    URL.revokeObjectURL(cachedUrl)
    urlCache.delete(file)
  }

  function emitValue(): void {
    onValueChange?.(
      Array.from(files.values()).map((fileState) => fileState.file),
    )
  }

  function reducer(current: StoreState, action: StoreAction): StoreState {
    switch (action.type) {
      case 'ADD_FILES': {
        for (const file of action.files) {
          files.set(file, {
            file,
            progress: 0,
            status: 'idle',
          })
        }

        emitValue()
        return { ...current, files }
      }

      case 'SET_FILES': {
        const newFileSet = new Set(action.files)
        for (const existingFile of files.keys()) {
          if (!newFileSet.has(existingFile)) {
            files.delete(existingFile)
          }
        }

        for (const file of action.files) {
          const existingState = files.get(file)
          if (!existingState) {
            files.set(file, {
              file,
              progress: 0,
              status: 'idle',
            })
          }
        }
        return { ...current, files }
      }

      case 'SET_PROGRESS': {
        const fileState = files.get(action.file)
        // Progress arrives one frame late (`requestAnimationFrame`): on a small
        // file it landed after `SET_SUCCESS` and sent the item back to
        // "Enviando: 0%" with the upload already done. A file with an error also
        // does not go back to uploading because of a late frame, not even one
        // carrying 0% (a part refused at the start, CMP-26); only the explicit
        // restart, dispatched directly and not `late`, does.
        const lateOnError =
          fileState?.status === 'error' && action.late === true
        if (fileState && fileState.status !== 'success' && !lateOnError) {
          files.set(action.file, {
            ...fileState,
            progress: action.progress,
            status: 'uploading',
          })
        }
        return { ...current, files }
      }

      case 'SET_SUCCESS': {
        const fileState = files.get(action.file)
        if (fileState) {
          files.set(action.file, {
            ...fileState,
            progress: 100,
            status: 'success',
          })
        }
        return { ...current, files }
      }

      case 'SET_ERROR': {
        const fileState = files.get(action.file)
        if (fileState) {
          files.set(action.file, {
            ...fileState,
            error: action.error,
            status: 'error',
          })
        }
        return { ...current, files }
      }

      case 'REMOVE_FILE': {
        revokePreviewUrl(action.file)
        files.delete(action.file)
        emitValue()
        return { ...current, files }
      }

      case 'SET_DRAG_OVER': {
        return { ...current, dragOver: action.dragOver }
      }

      case 'SET_INVALID': {
        return { ...current, invalid: action.invalid }
      }

      case 'CLEAR': {
        for (const file of files.keys()) revokePreviewUrl(file)

        files.clear()
        if (onValueChange) {
          onValueChange([])
        }
        return { ...current, files, invalid: false }
      }

      default: {
        const unreachable: never = action
        return unreachable
      }
    }
  }

  function getState(): StoreState {
    return state
  }

  function dispatch(action: StoreAction): void {
    state = reducer(state, action)
    for (const listener of listeners) {
      listener()
    }
  }

  function subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  return { getState, dispatch, subscribe }
}

const StoreContext = React.createContext<FileUploadStore | null>(null)

function useStoreContext(consumerName: string): FileUploadStore {
  return useRequiredContext(StoreContext, consumerName, ROOT_NAME)
}

function useStore<T>(selector: (state: StoreState) => T): T {
  const store = useStoreContext('useStore')

  const lastValueRef = useLazyRef<{ value: T; state: StoreState } | null>(
    () => null,
  )

  const getSnapshot = (): T => {
    const state = store.getState()
    const prevValue = lastValueRef.current

    if (prevValue && prevValue.state === state) {
      return prevValue.value
    }

    const nextValue = selector(state)
    lastValueRef.current = { value: nextValue, state }
    return nextValue
  }

  return React.useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot)
}

type FileUploadContextValue = {
  readonly inputId: string
  readonly dropzoneId: string
  readonly listId: string
  readonly labelId: string
  readonly disabled: boolean
  readonly dir: Direction
  readonly inputRef: React.RefObject<HTMLInputElement | null>
  readonly urlCache: WeakMap<File, string>
}

const FileUploadContext = React.createContext<FileUploadContextValue | null>(
  null,
)

function useFileUploadContext(consumerName: string): FileUploadContextValue {
  return useRequiredContext(FileUploadContext, consumerName, ROOT_NAME)
}

export {
  createStore,
  matchesAccept,
  useFileUploadContext,
  useLazyRef,
  useStore,
  useStoreContext,
  FileUploadContext,
  StoreContext,
  type Direction,
  type FileState,
  type FileUploadContextValue,
}
