/**
 * Keys that never become a column of the imported row: package markers
 * (`_originalId`, `_originalCreator`) and natives the target rewrites. The
 * export never writes a native key, so a package that carries one forged it.
 * `_originalCreator` is discarded: the creator of the imported row is always whoever
 * imported, never whoever built the file.
 */
export const RESERVED_ROW_KEYS = new Set([
  '_originalId',
  '_id',
  'id',
  '_originalCreator',
  'createdAt',
  'updatedAt',
  'creator',
  'updater',
  'status',
  'trashedAt',
  'draftAt',
])

/**
 * Native keys of a group sub-row that the package does not set either: the
 * export never writes them, and honouring them let the file pick who wrote a
 * forum message or when it was trashed. The sub-row `_id` stays as it was.
 */
export const RESERVED_GROUP_ITEM_KEYS = new Set([
  '_originalId',
  '_originalCreator',
  'createdAt',
  'updatedAt',
  'creator',
  'updater',
  'status',
  'trashedAt',
  'draftAt',
])

/**
 * Ceiling of the `.zip` sent to the import with files: the same body limit of
 * the kernel. The export zip can go past it (512 MB of attachments); in that
 * case, export fewer tables at a time.
 */
export const IMPORT_ARCHIVE_MAX_BYTES = 200 * 1024 * 1024
