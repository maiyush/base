import { RichText } from '#/components/common/rich-text'
import { cn } from '#/lib/cn'
import { FIELD_FORMAT } from '#/lib/entity'
import { readText } from '#/lib/row-read'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

type TableRowTextLongCellProps = {
  readonly row: WorkspaceRowShowResponse
  readonly field: WorkspaceFieldShowResponse
  readonly className?: string
}

export function TableRowTextLongCell({
  field,
  row,
  className,
}: TableRowTextLongCellProps): React.JSX.Element {
  const value = readText(row[field.slug]) ?? ''
  const isRenderedMarkdown = field.format === FIELD_FORMAT.RICH_TEXT

  if (!value) {
    return (
      <span
        data-testid="text-long-cell"
        className="text-muted-foreground text-sm"
      >
        -
      </span>
    )
  }

  if (isRenderedMarkdown) {
    return (
      <RichText
        data-slot="table-row-text-long-cell"
        data-testid="text-long-cell"
        content={value}
      />
    )
  }

  return (
    <p
      data-slot="table-row-text-long-cell"
      data-testid="text-long-cell"
      // `pre-line`: multi-line text became a single paragraph.
      className={cn(
        'text-muted-foreground text-sm whitespace-pre-line',
        className,
      )}
    >
      {value}
    </p>
  )
}
