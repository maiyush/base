import { TEMPLATE_CUSTOMIZABLES } from '@lowcodejs/shared'
import type { TemplateManifest } from '@lowcodejs/shared'

import { z, enumOf } from '#core/validator'

// The `template.json` of a template, validated at boot before the CSS is read.
const ID_REGEX = /^[a-z0-9][a-z0-9_-]*$/
const FILE_REGEX = /^[\w][\w.-]*$/
const SEMVER_REGEX = /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/

export const TemplateManifestSchema = z.looseObject({
  id: z.string().max(64).regex(ID_REGEX),
  name: z.string().min(1).max(100),
  version: z.string().max(64).regex(SEMVER_REGEX),
  author: z.string().min(1).max(255),
  description: z.string().max(1000).nullable().optional(),
  preview: z.string().max(255).regex(FILE_REGEX).nullable().optional(),
  fonts: z
    .array(
      z.object({
        family: z
          .string()
          .min(1)
          .max(64)
          .regex(/^[\w -]+$/),
        file: z.string().max(255).regex(FILE_REGEX),
        weight: z
          .string()
          .max(32)
          .regex(/^[\w ]+$/),
        style: z.enum(['normal', 'italic']),
      }),
    )
    .max(32)
    .optional(),
  supports: z.object({ darkMode: z.boolean() }),
  customizable: z.array(enumOf(TEMPLATE_CUSTOMIZABLES)).max(8),
})

export type TemplateManifestInput = z.infer<typeof TemplateManifestSchema>

/** A loaded template: the manifest, the CSS ready to serve and the folder it came from. */
export type TemplateEntry = {
  readonly manifest: TemplateManifest
  readonly stylesheet: string
  readonly directory: string
}

/** A servable file of a template: the path on disk and the MIME type. */
export type TemplateAsset = {
  readonly path: string
  readonly mime: string
}

export type LoadTemplatesResult = {
  readonly loaded: number
  readonly invalid: number
}

/**
 * The catalog of templates, read from the `TEMPLATES_DIR` folder at boot and
 * kept in memory: the folder is the source of truth, with no collection in the
 * database. An invalid template is ignored with an error in the log, without
 * bringing the process down. It keeps a contract: the I/O is the filesystem.
 */
export abstract class TemplateContract {
  /** Scans the folder and rebuilds the catalog. `root` swaps the folder (tests). */
  abstract load(root?: string): Promise<LoadTemplatesResult>

  abstract list(): Promise<ReadonlyArray<TemplateEntry>>

  abstract find(id: string): Promise<TemplateEntry | null>

  /**
   * The template to use for the `id` stored in the Setting: itself, or the
   * `default` when the folder disappeared from disk. `null` only when not even
   * the `default` exists.
   */
  abstract resolve(id: string): Promise<TemplateEntry | null>

  /** A font or preview the manifest declares; any other name is `null`. */
  abstract asset(id: string, file: string): Promise<TemplateAsset | null>
}
