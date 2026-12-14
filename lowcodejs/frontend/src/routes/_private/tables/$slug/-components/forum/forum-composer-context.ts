import React from 'react'

import type { ForumComposerLayout } from './forum-types'

type ForumComposerContextValue = {
  readonly layout: ForumComposerLayout
  /** An attachment uploading: the submit waits, otherwise the message would go without it. */
  readonly isUploading: boolean
  readonly setUploading: (uploading: boolean) => void
}

export const ForumComposerContext =
  React.createContext<ForumComposerContextValue | null>(null)

export function useForumComposerContext(
  consumer: string,
): ForumComposerContextValue {
  const context = React.use(ForumComposerContext)
  if (!context) {
    throw new Error(`<${consumer}> precisa estar dentro de <ForumComposer>`)
  }
  return context
}
