import { RichText } from '@lowcodejs/shared'

/**
 * The `<iframe>` snippet the user pastes into another site. Every value is
 * escaped: a table name with `"` (schema or spreadsheet import does not run
 * the name rule) would close `title` and add a handler that runs in the
 * embedding site's origin.
 */
export class EmbedCode {
  static iframe(url: string, title: string): string {
    return `<iframe src="${RichText.escapeAttribute(url)}" title="${RichText.escapeAttribute(title)}" width="100%" height="600" frameborder="0"></iframe>`
  }
}
