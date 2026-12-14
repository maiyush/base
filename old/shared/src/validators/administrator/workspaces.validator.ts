import type { Merge } from '../../merge.js'
import { ValidatorRules } from '../../validator.js'
import {
  identifier,
  partialFields,
  objectId,
  optionalText,
  requiredText,
  z,
} from '../../validator.js'
import { Slug } from '../../value-objects/slug.js'

/**
 * The input contract of the workspace dialogs (new, edit, import), the
 * same on both sides (_standards/architecture.md §10). Trash, export
 * and members only the API validates: they
 * follow below, in this same file.
 */

/**
 * The slug becomes a **database name** and a file path, besides a URL segment.
 * That is why the pattern is narrower than other entities': only lower case,
 * digits and hyphens.
 */
function workspaceSlug() {
  return z.string().trim().min(2).max(Slug.MAX_LENGTH).regex(Slug.PATTERN)
}

/**
 * The fields create and edit share. `description` stays out: it
 * accepts `null` (clearing) on both, and the update's `notNull` would refuse it.
 */
function workspaceFields() {
  return { name: requiredText(120) }
}

/**
 * The template's source plane, when the workspace is not born empty.
 *
 *   absent: empty workspace (default)
 *   `null`:  clone the structure of the **installation**
 *   `<id>`:  clone the structure of that workspace
 */
export function workspaceCreateBody() {
  return {
    ...workspaceFields(),
    slug: workspaceSlug(),
    description: optionalText(500),
    cloneFrom: objectId().nullable().optional(),
  }
}

// The slug does **not** go in: renaming would change the database and the storage prefix of the
// already written files, orphaning everything. Changing slug means recreating + migrating.
export function workspaceUpdateBody() {
  return {
    ...partialFields(workspaceFields()),
    description: optionalText(500),
  }
}

/**
 * Importing creates a **new** workspace from the package. `package` is a
 * **loose** object: the format belongs to `tables-import-export`, which already knows how to refuse
 * a package of an incompatible version. `nullable` because a workspace without tables exports an
 * empty package, and importing that means creating the empty workspace.
 */
export function workspaceImportBody() {
  return {
    ...workspaceFields(),
    slug: workspaceSlug(),
    description: optionalText(500),
    package: z.looseObject({}).nullable().optional(),
  }
}

export const AdministratorWorkspaceCreateValidator = z.object(
  workspaceCreateBody(),
)

export const AdministratorWorkspaceImportValidator = z.object(
  workspaceImportBody(),
)

export const AdministratorWorkspaceUpdateValidator = z.object({
  params: z.object(identifier()),
  body: z.object(workspaceUpdateBody()),
})

/**
 * Entry of the `workspaces` resource: one validator per action (`backend.md` §3).
 * Single source: the generator derives from here the route's JSON Schema, reading the
 * controller's `validate()`. Create, edit and import are the same as the
 * dialogs': the schemas above.
 */

export type AdministratorWorkspaceCreatePayload = z.infer<
  typeof AdministratorWorkspaceCreateValidator
>

export type AdministratorWorkspaceUpdatePayload = z.infer<
  typeof AdministratorWorkspaceUpdateValidator
>['body']

/** The schema pieces of administrator/workspaces: Zod factories its validators share. */
export class AdministratorWorkspacesSchemas {
  /**
   * `?trashed=true` returns the archived environments instead of the active ones; the
   * trash, which is the only path to restore. It stays with the instance
   * MASTER: for the others the parameter is ignored, because a member neither
   * sees nor restores an archived environment.
   */
  static readonly workspaceListQuery = () => {
    return {
      trashed: ValidatorRules.boolFlag(),
    }
  }

  /**
   * `?rows=true` carries the records along with the structure. Otherwise the package is only
   * the mould: tables, fields, relationships and menus.
   */
  static readonly workspaceExportQuery = () => {
    return {
      rows: ValidatorRules.boolFlag(),
    }
  }
}

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const AdministratorWorkspaceArchiveValidator = z.object(identifier())

export const AdministratorWorkspaceExportValidator = z.object({
  params: z.object(identifier()),
  query: z.object(AdministratorWorkspacesSchemas.workspaceExportQuery()),
})

export const AdministratorWorkspaceListValidator = z.object(
  AdministratorWorkspacesSchemas.workspaceListQuery(),
)

export const AdministratorWorkspaceDeleteValidator = z.object(identifier())

export const AdministratorWorkspaceUnarchiveValidator = z.object(identifier())

export const AdministratorWorkspaceSetDefaultValidator = z.object(identifier())

// ── What the client sends (`architecture.md` §10) ──────────────────────

export type AdministratorWorkspaceDeletePayload = z.infer<
  typeof AdministratorWorkspaceDeleteValidator
>

/** `slug` names the downloaded file; `_id` and `rows` go to the route. */
export type AdministratorWorkspaceExportPayload = Merge<
  z.infer<typeof AdministratorWorkspaceExportValidator>['params'],
  Merge<
    z.infer<typeof AdministratorWorkspaceExportValidator>['query'],
    { slug: string }
  >
>

export type AdministratorWorkspaceImportPayload = z.input<
  typeof AdministratorWorkspaceImportValidator
>
