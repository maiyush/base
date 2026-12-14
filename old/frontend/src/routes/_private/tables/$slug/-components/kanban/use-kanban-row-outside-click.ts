import { targetElement, targetHTMLElement } from '#/lib/dom-target'

import { KanbanInlineEscape } from './kanban-inline-escape'
import type { KanbanRowEditing } from './use-kanban-row-editing'
import { useDocumentCapture } from '../../-use-document-capture'

/**
 * Portaled popups that belong to the open editor: clicking inside them is not
 * "clicking outside the field". Enumerated on purpose — a `[data-slot$="-content"]`
 * would catch `dialog-content`, which is the card dialog itself, and then clicking on the
 * empty space of the modal would never collapse any editor.
 *
 * `sheet-content` comes in through the create related record Sheet, which opens from
 * inside a RELATIONSHIP field; `editor-*` are the Tiptap bubble menus.
 */
const OWNED_POPUP_SELECTOR = [
  '[data-slot="popover-content"]',
  '[data-slot="combobox-content"]',
  '[data-slot="select-content"]',
  '[data-slot="sheet-content"]',
  '[data-slot="alert-dialog-content"]',
  '[data-slot="mention-popup-root"]',
  '[data-slot="mention-list"]',
  '[data-slot^="editor-"]',
].join(',')

/** Container of the open field editor (title, description, attachments, extras). */
const FIELD_EDITOR_SELECTOR = '[data-slot="kanban-field-editor"]'
/** Container of the quick form editor (members, dates, list). */
const QUICK_EDITOR_SELECTOR = '[data-slot="kanban-quick-editor"]'
/** Container of the attachments section, including the file picker. */
const ATTACHMENTS_SELECTOR = '[data-slot="kanban-attachments"]'

type UseKanbanRowOutsideClickParams = {
  readonly editing: KanbanRowEditing
  readonly isAddingAttachments: boolean
  readonly isAttachmentUploading: boolean
  readonly attachmentUploadStoragesCount: number
  readonly onAttachmentAddCancel: () => void
}

/**
 * "Clicking outside the field, or on another field, saves." It is the only trigger: a
 * bubbled `onBlur` on the editor fired when OPENING datepicker/combobox (their
 * panel is portaled, so focus leaves the editor) and saved an old value.
 * A capture `pointerdown` runs before the `onClick` that opens the next editor,
 * which is what makes "clicking on another field" save the previous one first.
 * The handlers read the current render (`row`, `tasks`, `comments`, the submits)
 * through `useEffectEvent` inside the hook; the listener only comes and goes when an
 * editor opens or closes, not on every render.
 */
export function useKanbanRowOutsideClick({
  editing,
  isAddingAttachments,
  isAttachmentUploading,
  attachmentUploadStoragesCount,
  onAttachmentAddCancel,
}: UseKanbanRowOutsideClickParams): void {
  const {
    editTarget,
    setEditTarget,
    editingFieldSlug,
    setEditingFieldSlug,
    quickForm,
    extraForm,
    onValidQuick,
    onValidExtra,
  } = editing

  useDocumentCapture(
    Boolean(editTarget || editingFieldSlug || isAddingAttachments),
    {
      onPointerDown(event: PointerEvent): void {
        const target = targetElement(event.target)
        if (!target) return
        if (target.closest(OWNED_POPUP_SELECTOR)) return

        if (editingFieldSlug && !target.closest(FIELD_EDITOR_SELECTOR)) {
          // The rich editor hands over the value on blur (the rest goes with a 300 ms
          // debounce), and the browser only fires it after this `pointerdown`: the
          // text typed right before the outside click was lost. Blur first.
          const active = targetHTMLElement(document.activeElement)
          if (active?.closest(FIELD_EDITOR_SELECTOR)) active.blur()
          void extraForm.handleSubmit(onValidExtra)()
        }
        if (editTarget && !target.closest(QUICK_EDITOR_SELECTOR)) {
          void quickForm.handleSubmit(onValidQuick)()
        }
        if (
          isAddingAttachments &&
          !isAttachmentUploading &&
          attachmentUploadStoragesCount === 0 &&
          !target.closest(ATTACHMENTS_SELECTOR)
        ) {
          onAttachmentAddCancel()
        }
      },
      // Esc cancels the open editor: the saved value comes back, no PUT and the
      // card stays open. Saving is the outside click.
      onKeyDown(event: KeyboardEvent): void {
        if (!editTarget && !editingFieldSlug) return
        if (!KanbanInlineEscape.claim(event)) return
        if (editingFieldSlug) {
          extraForm.reset()
          setEditingFieldSlug(null)
        }
        if (editTarget) {
          quickForm.reset()
          setEditTarget(null)
        }
      },
    },
  )
}
