import { PrinterIcon } from '@phosphor-icons/react'

import { Button } from '#/components/ui/button'
import { m } from '#/paraglide/messages.js'

export function DocumentPrintButton({
  onClick,
}: {
  readonly onClick: () => void
}): React.JSX.Element {
  return (
    <Button
      data-slot="document-print-button"
      data-testid="document-print-btn"
      onClick={onClick}
      aria-label={m.views_document_print_button_print_save_pdf()}
      title={m.views_document_print_button_print_save_pdf()}
      variant="ghost"
      size="icon"
      className="z-overlay cursor-pointer absolute top-2 right-2 no-print"
    >
      <PrinterIcon />
    </Button>
  )
}
