import { RichText, RichTextContent } from '#/components/common/rich-text'
import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

type TableRowHtmlContentFieldProps = {
  readonly field: WorkspaceFieldShowResponse
}

/**
 * Fixed form notice. Empty takes no room: the viewer "Sem conteúdo"
 * showed in the middle of the form as if something were missing to fill.
 */
export function TableRowHtmlContentField({
  field,
}: TableRowHtmlContentFieldProps): React.JSX.Element | null {
  const content = field.htmlContent ?? ''
  if (RichTextContent.isEmpty(content)) return null
  return <RichText content={content} />
}
