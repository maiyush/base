import type { Merge } from '@lowcodejs/shared'

import type { ImportTableResult } from '#extensions/core/tools/tables-import-export/import-table.types'

/**
 * The **only** row keys the publisher returns. The list exists because the response is
 * public: building it field by field prevents a new field in the `Apps` table — an
 * internal moderation note, for example — from leaking along on the day someone
 * creates it through the UI.
 */
export const PUBLIC_FIELD_SLUGS = [
  'nome',
  'descricao',
  'categoria',
  'versao',
  'autor',
  'tabelas',
  'arquivo',
  'status',
] as const

/** One of the keys of `PUBLIC_FIELD_SLUGS`. */
export type PublicFieldSlug = (typeof PUBLIC_FIELD_SLUGS)[number]

/** A catalog app, already normalized from the remote row. */
export type RepositoryApp = {
  id: string
  name: string
  description: string
  category: string
  version: string
  author: string
  /** Names of the tables the package creates, for the screen to list before installing. */
  tables: Array<string>
  /**
   * URL of the JSON package. Signed and short-lived — whoever installs re-reads the
   * catalog right before downloading, never keeps this URL.
   */
  fileUrl: string
  /**
   * `false` when the central already knows the install will refuse the package (today:
   * method code). An old central does not send the field and the proxy returns `true`.
   */
  installable: boolean
  /** Code of the error the install would return; only with `installable: false`. */
  notInstallableReason?: string
}

/**
 * A catalog row as the **central** installation publishes it. The shape imitates the
 * row of the `Apps` table because that is the shape the consumer side's `normalize()`
 * already knows how to read — changing the contract would require updating central and
 * clients at the same instant, and they update at different paces.
 *
 * The value is loose (`unknown`) because the fields come from a low-code table,
 * but the **set** of keys is closed by `PUBLIC_FIELD_SLUGS` in the publisher.
 */
export type PublishedCatalogRow = Merge<
  Partial<Record<Exclude<PublicFieldSlug, 'arquivo'>, unknown>>,
  {
    _id: string
    arquivo?: Array<{ url: string; originalName: string; size: number }>
    installable?: boolean
    notInstallableReason?: string
  }
>

/** Published envelope. Same shape as the paginated row envelope, without `meta`. */
export type PublishedCatalog = {
  data: Array<PublishedCatalogRow>
}

/** What was renamed so as not to collide with what already existed in the installation. */
export type RepositoryRename = {
  from: string
  to: string
}

export type RepositoryInstallResult = Merge<
  ImportTableResult,
  {
    renamed: Array<RepositoryRename>
  }
>
