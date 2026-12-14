import { loader } from '@monaco-editor/react'
import type * as MonacoApi from 'monaco-editor'
import React from 'react'

/**
 * The Monaco namespace, typed by `monaco-editor` itself. The `Monaco` that
 * `@monaco-editor/react` 4.7 exports imports the subpath
 * `monaco-editor/esm/vs/editor/editor.api`, which the `exports` of
 * `monaco-editor` 0.57 does not resolve: the type arrived as an error (`any`) and nothing
 * called on it was checked.
 */
export type Monaco = typeof MonacoApi

let ready: Promise<void> | null = null

/**
 * Monaco and its workers come from our own bundle.
 *
 * Without `loader.config`, `@monaco-editor/react` downloads Monaco from jsDelivr, and the
 * `ts.worker` is born from a blob that does a cross-origin `importScripts` on the CDN;
 * in a browser that blocks that (Brave with shields) the worker died with
 * `NetworkError` and the methods editor had no IntelliSense.
 *
 * The import is dynamic and only runs on the client: `monaco-editor` touches `window` and
 * `self` when loading, and SSR would break if it came in through the static graph.
 */
export function loadLocalMonaco(): Promise<void> {
  if (ready) return ready

  ready = (async (): Promise<void> => {
    const [monaco, editorWorker, tsWorker] = await Promise.all([
      import('monaco-editor'),
      import('monaco-editor/editor/editor.worker?worker'),
      import('monaco-editor/language/typescript/ts.worker?worker'),
    ])

    self.MonacoEnvironment = {
      getWorker(_workerId: string, label: string): Worker {
        if (label === 'typescript' || label === 'javascript') {
          return new tsWorker.default()
        }
        return new editorWorker.default()
      },
    }

    loader.config({ monaco })
  })()

  return ready
}

/** `true` when local Monaco is configured and `<Editor>` can mount. */
export function useLocalMonaco(): boolean {
  const [isReady, setIsReady] = React.useState(false)

  React.useEffect((): (() => void) => {
    let active = true
    void (async (): Promise<void> => {
      await loadLocalMonaco()
      if (active) setIsReady(true)
    })()
    return (): void => {
      active = false
    }
  }, [])

  return isReady
}
