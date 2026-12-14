/** Integer percentage of `processed` over `total`, from 0 to 100 (0 without total). */
export function progressPercent(processed: number, total: number): number {
  if (total <= 0) return 0
  return Math.min(100, Math.round((processed / total) * 100))
}

export type StepState = 'completed' | 'active' | 'pending'

/**
 * The visual state of a step, derived from its position relative to the current one.
 * It serves both step bars: the import wizard one and the setup one.
 */
export function resolveStepState(index: number, current: number): StepState {
  if (index < current) return 'completed'
  if (index === current) return 'active'
  return 'pending'
}
