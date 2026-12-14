import * as React from 'react'

type UploadingContextValue = {
  readonly registerUpload: (key: string) => void
  readonly unregisterUpload: (key: string) => void
  readonly isUploading: boolean
}

const UploadingContext = React.createContext<UploadingContextValue | null>(null)

export function UploadingProvider({
  children,
}: {
  readonly children: React.ReactNode
}): React.JSX.Element {
  const [uploads, setUploads] = React.useState<Set<string>>(new Set())

  const registerUpload = (key: string): void => {
    setUploads((prev) => {
      const next = new Set(prev)
      next.add(key)
      return next
    })
  }

  const unregisterUpload = (key: string): void => {
    setUploads((prev) => {
      const next = new Set(prev)
      next.delete(key)
      return next
    })
  }

  const value = {
    registerUpload,
    unregisterUpload,
    isUploading: uploads.size > 0,
  }

  return (
    <UploadingContext.Provider value={value}>
      {children}
    </UploadingContext.Provider>
  )
}

export function useUploadingContext(): UploadingContextValue | null {
  return React.use(UploadingContext)
}

export function useIsUploading(): boolean {
  const ctx = React.use(UploadingContext)
  return ctx?.isUploading ?? false
}
