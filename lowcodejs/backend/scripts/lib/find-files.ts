import { readdir } from 'node:fs/promises'
import { join } from 'node:path'

export class FindFiles {
  /**
   * The files under `root` (recursive) whose name matches the predicate, as
   * `join(root, relative)`, in order. A missing or unreadable root is an empty list.
   * Used by `openapi-generate` and `authz-check` (controllers) and by
   * `scope-check` (models).
   */
  static async findFiles(
    root: string,
    matches: (name: string) => boolean,
  ): Promise<string[]> {
    try {
      const entries = await readdir(root, {
        recursive: true,
        withFileTypes: true,
      })

      return entries
        .filter((entry) => entry.isFile() && matches(entry.name))
        .map((entry) => join(entry.parentPath, entry.name))
        .sort()
    } catch {
      return []
    }
  }
}
