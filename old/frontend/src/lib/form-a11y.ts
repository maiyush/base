/**
 * The pair that ties a field to its error message for assistive tech
 * (frontend.md §10.3, _doc-lib/react-hook-form.md#advanced-usage#AccessibilityA11y):
 * the control spreads `invalidProps(invalid, id)` and the `FieldError` takes
 * `id={errorId(id)}`. The kit fields get the same pair from
 * `useFieldValidation`; this is for the fields written by hand.
 */

type InvalidProps = {
  readonly 'aria-invalid': boolean
  readonly 'aria-describedby': string | undefined
}

/** Id of the error message of the control whose id is `id`. */
export function errorId(id: string): string {
  return `${id}-error`
}

/**
 * `aria-invalid` plus `aria-describedby` pointing at the error, only while the
 * field is invalid: a reference to an element that is not rendered would be
 * read as nothing at best.
 */
export function invalidProps(invalid: boolean, id: string): InvalidProps {
  if (!invalid) return { 'aria-invalid': false, 'aria-describedby': undefined }
  return { 'aria-invalid': true, 'aria-describedby': errorId(id) }
}
