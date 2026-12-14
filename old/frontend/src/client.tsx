import { StartClient } from '@tanstack/react-start/client'
import { startTransition } from 'react'
import { hydrateRoot } from 'react-dom/client'

/**
 * The default TanStack Start entry, without `StrictMode`.
 *
 * In dev `StrictMode` mounts, unmounts and remounts each component. Since every
 * `queryFn` forwards the `signal` (the query is canceled when the last observer
 * leaves), each GET of the shell and the lists went out twice, and the socket
 * connected twice, only in dev (FE-019). In production `StrictMode` does none of
 * that; here dev starts behaving like production.
 */
startTransition(() => {
  hydrateRoot(document, <StartClient />)
})
