import type {
  ImportConnection,
  SourceCapabilities,
} from '#extensions/core/tools/installation-import/ir.types'

/** A connection without its credential: what every read but one returns. */
export type ImportConnectionSummary = Omit<ImportConnection, 'url'>

/** What a save writes; `url` comes sealed. */
export type ImportConnectionWrite = {
  name: string
  url: string
  dataDatabase: string | null
  capabilities: SourceCapabilities
  lastTestedAt: Date
}

/**
 * The source connections (`domain.md` §5). The documents are global: they do
 * not take the `ScopedCollection` plane (see `models/import-connection.ts`).
 * The cut is the owner: every read takes him, and someone else's connection
 * answers as missing. The `url` is `hidden` and sealed: only the reads that
 * say so bring it, and this side never opens it.
 */
export abstract class ImportConnectionRepository {
  /** The owner's live connections to that system database, `url` included. */
  abstract listOwnedForDatabase(
    owner: string,
    systemDatabase: string,
  ): Promise<ImportConnection[]>

  abstract create(
    data: ImportConnectionWrite & { systemDatabase: string; owner: string },
  ): Promise<ImportConnectionSummary>

  /** Writes a fresh test of the connection; `null` when it is gone. */
  abstract refresh(
    id: string,
    data: ImportConnectionWrite,
  ): Promise<ImportConnectionSummary | null>

  /** The owner's live connections, newest first. */
  abstract listOwned(owner: string): Promise<ImportConnectionSummary[]>

  abstract findOwned(
    id: string,
    owner: string,
  ): Promise<ImportConnectionSummary | null>

  /** The owner's live connection **with** the sealed `url`. */
  abstract findOwnedWithUrl(
    id: string,
    owner: string,
  ): Promise<ImportConnection | null>
}
