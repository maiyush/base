export { ActionDialog } from './action-dialog'
export type { ActionDialogConfig, ActionDialogProps } from './action-dialog'

/**
 * The parts are the `ConfirmDialog` ones, with the name from here.
 *
 * `ActionDialog` **is** a `ConfirmDialog` that carries its own mutation, so
 * the context the buttons read already is its own. A provider of its own just to
 * rename the parts would be a stateless context -- what `compound-pattern`
 * calls "unnecessary Context overhead".
 */
export {
  ConfirmDialogCancel as ActionDialogCancel,
  ConfirmDialogConfirm as ActionDialogConfirm,
  ConfirmDialogDescription as ActionDialogDescription,
  ConfirmDialogFooter as ActionDialogFooter,
  ConfirmDialogHeader as ActionDialogHeader,
  ConfirmDialogTitle as ActionDialogTitle,
} from '#/components/common/confirm-dialog'
