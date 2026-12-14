import { formatDecimal } from '#/lib/br-number'
import { FIELD_FORMAT } from '#/lib/entity'
import { readText } from '#/lib/row-read'
import { MaskedText, isSafeHref } from '@lowcodejs/shared'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

type TableRowTextShortCellProps = {
  readonly row: WorkspaceRowShowResponse
  readonly field: WorkspaceFieldShowResponse
}

export function TableRowTextShortCell({
  field,
  row,
}: TableRowTextShortCellProps): React.JSX.Element {
  const value = readText(row[field.slug]) ?? ''

  if (!value) {
    return (
      <p
        data-slot="table-row-text-short-cell"
        data-testid="text-short-cell"
        className="text-muted-foreground text-sm block truncate"
      >
        -
      </p>
    )
  }

  if (field.format === FIELD_FORMAT.PASSWORD) {
    return (
      <p
        data-slot="table-row-text-short-cell"
        data-testid="text-short-cell"
        className="text-muted-foreground text-sm block truncate"
      >
        ••••••••
      </p>
    )
  }

  if (field.format === FIELD_FORMAT.EMAIL) {
    return (
      <a
        data-slot="table-row-text-short-cell"
        data-testid="text-short-cell"
        href={`mailto:${value}`}
        title={value}
        className="text-sm block truncate text-link hover:underline"
      >
        {value}
      </a>
    )
  }

  // The value is what someone typed on the row. With a scheme outside the allowlist the
  // field falls into the paragraph below: it stays readable, but stops being a
  // clickable destination.
  if (field.format === FIELD_FORMAT.URL && isSafeHref(value)) {
    return (
      <a
        data-slot="table-row-text-short-cell"
        data-testid="text-short-cell"
        href={value}
        target="_blank"
        rel="noopener noreferrer"
        title={value}
        className="text-sm block truncate max-w-62.5 text-link hover:underline"
      >
        {value}
      </a>
    )
  }

  // Decimal saved as `1234.56`; the screen shows `1.234,56`.
  // CPF, CNPJ and phone saved as digits; the screen shows them masked.
  let display = MaskedText.display(field.format, value)
  if (field.format === FIELD_FORMAT.DECIMAL) display = formatDecimal(value)

  return (
    <p
      data-slot="table-row-text-short-cell"
      data-testid="text-short-cell"
      className="text-muted-foreground text-sm block truncate"
      title={display}
    >
      {display}
    </p>
  )
}
