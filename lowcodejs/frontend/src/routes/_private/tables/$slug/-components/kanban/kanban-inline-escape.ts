/**
 * Open popups that answer Esc themselves: the datepicker and member pickers
 * (popover, combobox, select), the mention list and the sheet/alert opened
 * from a field. While one of them is open, Esc closes it and nothing else.
 */
const ESCAPE_OWNER_POPUP_SELECTOR = [
  '[data-slot="popover-content"]',
  '[data-slot="combobox-content"]',
  '[data-slot="select-content"]',
  '[data-slot="mention-list"]',
  '[data-slot="sheet-content"]',
  '[data-slot="alert-dialog-content"]',
].join(',')

/**
 * Esc inside the card's inline editors (members, dates, extra fields) means
 * "cancel": nothing is saved and the card stays open.
 *
 * The caller listens on the document in the capture phase, so stopping the
 * event there keeps it from reaching the Base UI dialog, which would close the
 * card with reason `escape-key`
 * (`_doc-lib/base-ui.md#react/components/dialog`,
 * https://base-ui.com/react/components/dialog.md, `Root.ChangeEventDetails`).
 */
export class KanbanInlineEscape {
  /** Takes the Esc for the inline editor; `false` leaves it to its owner. */
  static claim(event: KeyboardEvent): boolean {
    if (event.key !== 'Escape') return false
    if (document.querySelector(ESCAPE_OWNER_POPUP_SELECTOR)) return false
    event.preventDefault()
    event.stopPropagation()
    return true
  }
}
