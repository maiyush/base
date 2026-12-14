import React from 'react'

/**
 * Stopwatch for the time floor (`timeCreep`): ms since the `jobId` started,
 * while `running`. Stopped, it keeps the last value; another `jobId` (or `null`)
 * goes back to 0. The two owners of the bar (import and repository install)
 * had this effect copied.
 */
export function useImportElapsed(
  jobId: string | null,
  running: boolean,
): number {
  const [elapsed, setElapsed] = React.useState({ jobId, ms: 0 })

  React.useEffect(() => {
    if (!jobId || !running) return
    const startedAt = Date.now()
    const interval = setInterval(
      () => setElapsed({ jobId, ms: Date.now() - startedAt }),
      200,
    )
    return (): void => clearInterval(interval)
  }, [jobId, running])

  if (elapsed.jobId !== jobId) return 0
  return elapsed.ms
}
