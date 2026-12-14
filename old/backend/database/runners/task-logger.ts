/**
 * Logger shared by migrations and seeders.
 *
 * Standardizes the vocabulary and format of the boot output (migrations + seeders),
 * in human PT-BR. Each step prints its title exactly once:
 *
 *   - Idempotent state / no work / failure are terminal and print the
 *     title on their own (`skipped`, `noop`, `failed`).
 *   - When the step actually runs, `running()` prints the title, followed by
 *     `item()` per entity and `done(summary)` with the indented summary.
 */

import { format } from 'node:util'

import { DateFormat } from '#core/date-format'
import { ErrorText } from '#exceptions/http.exception'
import { Env } from '#start/env'

const GREEN = '\x1b[32m'
const RED = '\x1b[31m'
const DIM = '\x1b[2m'
const RESET = '\x1b[0m'

export class TaskLogger {
  private readonly title: string

  constructor(title: string) {
    this.title = title
  }

  /** The step actually started running. */
  running(): void {
    process.stdout.write(
      `${format(`  ${DIM}↻${RESET} ${this.title}: aplicando...`)}\n`,
    )
  }

  /** Step already applied before (idempotent). Prints the title. */
  skipped(at?: Date): void {
    let when = ''
    if (at) when = ` em ${this.formatDate(at)}`
    process.stdout.write(
      `${format(`  ${GREEN}✓${RESET} ${this.title}: já aplicado${when}`)}\n`,
    )
  }

  /** Detail line per entity (e.g. one per table). */
  item(line: string): void {
    process.stdout.write(`${format(`      ${DIM}•${RESET} ${line}`)}\n`)
  }

  /** Step finished successfully. Indented summary, without repeating the title. */
  done(summary?: string): void {
    let tail = ''
    if (summary) tail = ` ${summary}`
    process.stdout.write(`${format(`      ${GREEN}✓${RESET}${tail}`)}\n`)
  }

  /** Finished in a single line, with the title (used by seeders). */
  ok(detail?: string): void {
    let tail = ''
    if (detail) tail = `: ${detail}`
    process.stdout.write(
      `${format(`  ${GREEN}✓${RESET} ${this.title}${tail}`)}\n`,
    )
  }

  /** Nothing to do / ignored. Prints the title. */
  noop(reason: string): void {
    process.stdout.write(
      `${format(`  ${DIM}•${RESET} ${this.title}: ${reason}`)}\n`,
    )
  }

  /** The step failed. Prints the title. */
  failed(error: unknown): void {
    process.stderr.write(
      `${format(`  ${RED}✗${RESET} ${this.title} falhou: ${ErrorText.errorMessage(error)}`)}\n`,
    )
  }

  private formatDate(date: Date): string {
    // Outside the container (migration and seed): the pure function that
    // `DateService.formatPtBR` uses, in the same time zone.
    return DateFormat.formatShortPtBR(date, Env.APP_TIMEZONE)
  }
}
