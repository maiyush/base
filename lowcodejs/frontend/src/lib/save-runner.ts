/**
 * Serializes the auto-save saves without losing the last one.
 *
 * A request that arrives with another in flight is not discarded: it gets marked, and runs
 * only once when the current one ends, reading the form at that moment. Several
 * requests during the same flight collapse into a single resend. Discarding was what
 * made the edit made during a save vanish until the periodic fallback.
 */
export type SaveRunner = {
  /** Resolves when the requested save (or the resend that absorbed it) finishes. */
  run: () => Promise<void>
  isRunning: () => boolean
}

export function createSaveRunner(save: () => Promise<void>): SaveRunner {
  let inFlight: Promise<void> | null = null
  let pending = false

  async function loop(): Promise<void> {
    try {
      do {
        pending = false
        await save()
      } while (pending)
    } finally {
      inFlight = null
      pending = false
    }
  }

  function run(): Promise<void> {
    if (inFlight) {
      pending = true
      return inFlight
    }
    inFlight = loop()
    return inFlight
  }

  return { run, isRunning: (): boolean => inFlight !== null }
}
