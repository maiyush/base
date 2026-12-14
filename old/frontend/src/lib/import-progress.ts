import { m } from '#/paraglide/messages.js'
/** The `/table-import` namespace events (`hooks/use-table-import-socket`). */
export type TableImportPhase = 'structure' | 'rows' | 'relationships' | 'menus'

export type TableImportProgress = {
  job_id: string
  phase: TableImportPhase
  processed: number
  total: number
  current_table: string | null
  failed: number
}

export type TableImportCompleted = {
  job_id: string
  importedFields: number
  importedRows: number
  importedMenus: number
  tables: Array<{ slug: string; name: string }>
}

export type TableImportError = {
  job_id: string
  message: string
}

/**
 * The progress bar math of the table importer. The
 * `core/tables-import-export` tool and the `core/repository` module run the **same**
 * importer and need the **same** bar; two calculations for the same
 * progress would silently diverge.
 */

export const PHASE_LABELS = {
  structure: m.import_phase_structure,
  rows: m.import_phase_rows,
  relationships: m.import_phase_relationships,
  menus: m.import_phase_menus,
} satisfies Record<TableImportPhase, () => string>

/**
 * Converts the backend real progress event into a bar percentage. The
 * `rows` phase is the long part and gets the largest range (15% to 80%), proportional
 * to the records already inserted.
 */
export function phaseToPercent(progress: {
  phase: TableImportPhase
  processed: number
  total: number
}): number {
  switch (progress.phase) {
    case 'structure':
      return 12
    case 'rows':
      if (progress.total > 0) {
        return 15 + (progress.processed / progress.total) * 65
      }
      return 50
    case 'relationships':
      return 85
    case 'menus':
      return 90
    default:
      return 0
  }
}

/**
 * Time floor: ensures the bar always advances smoothly (decelerating)
 * even when WebSocket events arrive spaced out or do not arrive; this way
 * it never freezes or gets stuck at a fixed value waiting for the end.
 */
export function timeCreep(elapsedMs: number): number {
  return 90 * (1 - Math.exp(-elapsedMs / 5000))
}

/**
 * Step name from the current percentage; used when there are no WebSocket
 * events, so the phase names still show as the bar rises.
 */
export function labelFromPercent(percent: number): string {
  if (percent < 18) return PHASE_LABELS.structure()
  if (percent < 70) return PHASE_LABELS.rows()
  if (percent < 88) return PHASE_LABELS.relationships()
  return PHASE_LABELS.menus()
}

/**
 * Bar percentage and label: the larger of the REAL progress (backend
 * events) and the time floor, capped at 96% until the import actually
 * completes (then it goes to 100%).
 */
export function importBar(
  elapsedMs: number,
  progress: TableImportProgress | null,
  done: boolean,
): { percent: number; label: string } {
  let realPct = 0
  if (progress) realPct = phaseToPercent(progress)
  let percent = Math.round(
    Math.min(96, Math.max(timeCreep(elapsedMs), realPct)),
  )
  if (done) percent = 100

  let label = labelFromPercent(percent)
  if (progress) label = PHASE_LABELS[progress.phase]()
  if (done) label = m.import_phase_done()

  return { percent, label }
}
