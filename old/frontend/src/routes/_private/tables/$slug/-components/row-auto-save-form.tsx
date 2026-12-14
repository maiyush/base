import { useQuery, useQueryClient } from '@tanstack/react-query'
import React from 'react'
import { useForm, useFormState, useWatch } from 'react-hook-form'
import { toast } from 'sonner'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
  createConfirmHandle,
} from '#/components/common/confirm-dialog'
import type { ConfirmHandle } from '#/components/common/confirm-dialog'
import { AutoSaveStatusIndicator } from '#/components/common/dynamic-table'
import { ExtensionSlot } from '#/components/common/extension-slot'
import { PageShellFooter } from '#/components/common/page-shell'
import { AccessDenied } from '#/components/common/route-status'
import {
  UploadingProvider,
  useIsUploading,
} from '#/components/common/uploading-context'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { FieldGroup } from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { useAutoSave } from '#/hooks/use-auto-save'
import { useRequestedTarget } from '#/hooks/use-open-on-request'
import { useExtensionActive, useSession } from '#/hooks/use-session'
import {
  useFieldVisibility,
  useTablePermission,
} from '#/hooks/use-table-permission'
import type { HTTPError } from '#/integrations/tanstack-query/http'
import {
  useTableRowAutoSaveMutation,
  useTableRowCreateMutation,
  useTableRowDeleteMutation,
  useTableRowUpdateMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { conditionalFieldsRuntimeQueryOptions } from '#/integrations/tanstack-query/queries/extensions/forms'
import {
  omitHiddenConditionalValues,
  resolveConditionalVisibility,
} from '#/lib/conditional-form-rules'
import { firstCategoryField, headerSorter } from '#/lib/document-helpers'
import { FIELD_TYPE } from '#/lib/entity'
import { applyHTTPErrorToForm } from '#/lib/form-errors'
import { handleApiError } from '#/lib/handle-api-error'
import { leaveRowForm } from '#/lib/row-form-exit'
import { RowFormSchema } from '#/lib/row-form-schema'
import { isEmptyFormValue } from '#/lib/row-form-value'
import { readRows } from '#/lib/row-read'
import type { CreateRowDefaultValue, FieldValue, RowValues } from '#/lib/table'
import {
  buildCreateRowDefaultValues,
  buildRowPayload,
  buildUpdateRowDefaultValues,
  isManagedRelationship,
  isUserFormField,
} from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  RowPayload,
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { GroupRowsInline } from './group-rows'
import { RelationshipRowsInline } from './relationship-management'
import { RowFormFields } from './row-fields-create'

type AutoSaveRowFormProps = {
  readonly table: WorkspaceTableShowResponse
  readonly rowId?: string
  readonly existingRow?: WorkspaceRowShowResponse
  readonly initialCategory?: string
  readonly onBack?: () => void | Promise<void>
  readonly backGuardRef?: React.RefObject<(() => void) | null>
}

// `status` only comes when the table has the native STATUS field; without it, the
// draft is the record with `draftAt` (the same rule as the API auto-save).
function isDraftRow(row: WorkspaceRowShowResponse | undefined): boolean {
  return row?.status === 'draft' || (!row?.status && Boolean(row?.draftAt))
}

function hasValue(value: FieldValue | undefined): boolean {
  return !isEmptyFormValue(value)
}

export function AutoSaveRowForm(
  props: AutoSaveRowFormProps,
): React.JSX.Element {
  return (
    <UploadingProvider>
      <AutoSaveRowFormContent {...props} />
    </UploadingProvider>
  )
}

function AutoSaveRowFormContent({
  table,
  rowId: initialRowId,
  existingRow,
  initialCategory,
  onBack,
  backGuardRef,
}: AutoSaveRowFormProps): React.JSX.Element {
  const permissions = useTablePermission(table)
  const isUploading = useIsUploading()
  const queryClient = useQueryClient()
  const isAuthenticated = useSession().isAuthenticated

  const isNewRecord = !initialRowId
  const rowIdRef = React.useRef<string | undefined>(initialRowId)
  // Mirrors the rowId in state to re-render the groups section when the
  // new record is persisted by the auto-save (refs do not trigger a render).
  const [persistedRowId, setPersistedRowId] = React.useState<
    string | undefined
  >(initialRowId)
  const [isDraft, setIsDraft] = React.useState<boolean>(isDraftRow(existingRow))
  const [missingRequired, setMissingRequired] = React.useState<boolean>(false)
  const discardRequest = useRequestedTarget<null, ConfirmHandle>(
    createConfirmHandle,
  )
  const leaveRequest = useRequestedTarget<null, ConfirmHandle>(
    createConfirmHandle,
  )
  const { request: requestDiscard } = discardRequest
  const { request: requestLeave } = leaveRequest
  // Links count per RELATIONSHIP field, reported by the repeater. Used
  // to validate the side required flag without reading the form (links live outside it).
  const relationshipLinkCountRef = React.useRef<Record<string, number>>({})
  const handleLinkCountChange = (fieldSlug: string, count: number): void => {
    relationshipLinkCountRef.current[fieldSlug] = count
  }

  const slug = table.slug

  const { isFieldVisible } = useFieldVisibility()

  const order = table.fieldOrderForm
  const fields: Array<WorkspaceFieldShowResponse> = table.fields
    .filter((f) => !f.trashed && isFieldVisible(f, 'form'))
    .sort(headerSorter(order))

  // A relationship in 'manage' mode stays out of the generic required fields: its
  // values do not live in the form (handled by the repeater through /links); required is
  // validated by the links count. In 'select' mode the value lives in the form
  // (combobox) and follows the normal required path.

  const requiredFields: Array<WorkspaceFieldShowResponse> = fields.filter(
    (f) => {
      if (!f.required || f.native) return false
      // Only N:N 'manage' stays out (links through /links); 1:1/1:N become a select.
      if (isManagedRelationship(f)) return false
      return true
    },
  )

  // Field groups shown on the form. Saved separately through the group-rows
  // endpoints (they need a rowId), not in the main record payload.

  const formGroupFields: Array<WorkspaceFieldShowResponse> =
    table.fields.filter(
      (f) =>
        f.type === FIELD_TYPE.FIELD_GROUP &&
        isFieldVisible(f, 'form') &&
        !f.trashed,
    )

  // RELATIONSHIP fields in 'manage' mode (repeater): persisted through /links,
  // outside the payload. 'select' mode is rendered by RowFormFields (combobox) and
  // goes in the payload (dual-write). Missing formMode = 'select'.

  const formRelationshipFields: Array<WorkspaceFieldShowResponse> =
    table.fields.filter(
      (f) =>
        isManagedRelationship(f) && isFieldVisible(f, 'form') && !f.trashed,
    )

  // Only the 'manage' mode slugs leave the payload (select stays in the dual-write).

  const relationshipSlugs: Set<string> = new Set(
    formRelationshipFields.map((f) => f.slug),
  )

  function computeCategoryOverride(): CreateRowDefaultValue | undefined {
    if (!initialCategory) return undefined
    const categoryField = firstCategoryField(
      table.fields,
      table.fieldOrderForm,
      table.layoutFields,
    )
    if (!categoryField) return undefined
    return { [categoryField.slug]: [initialCategory] }
  }
  const categoryOverride = computeCategoryOverride()

  function computeDefaultValues(): CreateRowDefaultValue {
    if (existingRow) {
      return buildUpdateRowDefaultValues(existingRow, fields)
    }
    return buildCreateRowDefaultValues(fields, categoryOverride)
  }
  const defaultValues = computeDefaultValues()

  // The save fires on the field blur. triggerSave only exists after the form
  // (it depends on performSave), so the listener calls it through a ref.
  const triggerSaveRef = React.useRef<() => void>((): void => {})

  // The record rules are the shared schema of these fields (`RowSchemaBuilder`),
  // through the resolver: per field on `onTouched`, and on demand below.
  const form = useForm<RowValues>({
    defaultValues,
    resolver: RowFormSchema.resolver(fields),
    mode: 'onTouched',
  })

  /**
   * Dynamic form: the field list comes from the table, not from a `const`.
   * The helper needs it to know what a field is and what becomes `root` — without
   * it a key the backend started sending would vanish silently.
   */
  const formFields = fields.map((field) => field.slug)

  /**
   * Runs the form resolver on the given fields **before** submitting and says
   * whether they passed. It is not an API error, so it does not go through
   * `applyHTTPErrorToForm`: there is no status, no `code`, and no 5xx to become
   * a toast.
   */
  const validateFields = async (
    fieldList: ReadonlyArray<WorkspaceFieldShowResponse>,
  ): Promise<boolean> => {
    const names = fieldList.map((field) => field.slug)
    const valid = await form.trigger(names)
    for (const name of names) {
      if (!form.getFieldState(name).invalid) continue
      // Marks as touched: in `mode: 'onTouched'` RHF only revalidates on a value
      // change what was already touched, and the "X é obrigatório" of a
      // field without blur (category, selectors) did not go away on picking.
      form.setValue(name, form.getValues(name), { shouldTouch: true })
    }
    return valid
  }

  // `useFormState`: a render read of `form.formState` goes stale under the React
  // Compiler (same cause as TASKS 20.41, see `useSaveOnChangeForm`).
  const { isDirty } = useFormState({ control: form.control })
  const formValues = useWatch({ control: form.control })
  const conditionalFieldsActive = useExtensionActive('conditional-fields')
  const conditionalConfig = useQuery(
    conditionalFieldsRuntimeQueryOptions(slug, conditionalFieldsActive),
  )

  const conditionalVisibility = resolveConditionalVisibility(
    fields,
    conditionalConfig.data?.rules ?? [],
    formValues,
  )

  const visibleFields = conditionalVisibility.visibleFields
  // The three lists without what the conditional rule hid.
  function computeVisibleRequiredFields(): {
    visibleRequiredFields: Array<WorkspaceFieldShowResponse>
    visibleFormGroupFields: Array<WorkspaceFieldShowResponse>
    visibleFormRelationshipFields: Array<WorkspaceFieldShowResponse>
  } {
    const shown = (
      list: Array<WorkspaceFieldShowResponse>,
    ): Array<WorkspaceFieldShowResponse> =>
      list.filter(
        (field) => !conditionalVisibility.hiddenFieldIds.has(field._id),
      )
    return {
      visibleRequiredFields: shown(requiredFields),
      visibleFormGroupFields: shown(formGroupFields),
      visibleFormRelationshipFields: shown(formRelationshipFields),
    }
  }
  const {
    visibleRequiredFields,
    visibleFormGroupFields,
    visibleFormRelationshipFields,
  } = computeVisibleRequiredFields()

  // The fields that go in the record payload: the relationships handled through
  // /links stay out.
  const payloadFieldsOf = (
    fieldList: Array<WorkspaceFieldShowResponse>,
  ): Array<WorkspaceFieldShowResponse> =>
    fieldList.filter((f) => !relationshipSlugs.has(f.slug))

  // The record payload without the values the conditional rule hides (PLG-02).
  const rowPayloadFrom = (
    fieldList: Array<WorkspaceFieldShowResponse>,
  ): RowPayload =>
    buildRowPayload(
      omitHiddenConditionalValues(
        form.getValues(),
        fields,
        conditionalVisibility.hiddenFieldIds,
      ),
      payloadFieldsOf(fieldList),
    )

  // The record fields the form draws and validates: shown (a field the
  // conditional rule hides is not required) and in the payload.
  const validatedFields = payloadFieldsOf(visibleFields).filter(isUserFormField)

  // The save error goes back to the field; 5xx gets "Tentar de novo" in the toast,
  // as in the other forms.
  const onSaveError = (error: HTTPError, retry?: () => void): void => {
    applyHTTPErrorToForm({
      form,
      error,
      fields: formFields,
      context: m.feedback_row_auto_save_form_error_saving_record(),
      onRetry: retry,
    })
  }

  const autoSave = useTableRowAutoSaveMutation({
    onSuccess(data: WorkspaceRowShowResponse): void {
      setIsDraft(isDraftRow(data))
      if (!rowIdRef.current) {
        rowIdRef.current = data._id
      }
      setPersistedRowId(data._id)
    },
    onError: (error) => onSaveError(error),
  })

  // Saving (publishing) uses the real create/update endpoints, which apply the
  // backend required fields guard and set status='published'.
  const create = useTableRowCreateMutation({
    onSuccess(data: WorkspaceRowShowResponse): void {
      rowIdRef.current = data._id
      setPersistedRowId(data._id)
      setIsDraft(false)
      // Table and field notify on save; the record went out silently.
      toast.success(m.rows_row_auto_save_form_record_created())
    },
    onError: (error, variables) =>
      onSaveError(error, () => create.mutate(variables)),
  })

  const update = useTableRowUpdateMutation({
    onSuccess(): void {
      // Salvar publishes through update on the new record too (the draft already
      // exists): the message follows what the person did, not the endpoint.
      let message: string = m.rows_auto_save_saved()
      if (isDraft) message = m.rows_auto_save_created()
      setIsDraft(false)
      toast.success(message)
    },
    onError: (error, variables) =>
      onSaveError(error, () => update.mutate(variables)),
  })

  const deleteDraft = useTableRowDeleteMutation({
    onError(error: HTTPError): void {
      handleApiError(error, {
        context: m.feedback_row_auto_save_form_error_discarding_draft(),
      })
    },
  })

  const performSave = async (): Promise<void> => {
    // The gate at the save itself, not only in `canSave`: `saveNow` and the
    // save runner's queued resend call the save directly, and one queued before
    // the discard still went out and hit 404 on the deleted draft (ROW-02).
    if (finalizedRef.current) return
    if (isUploading) return

    const data = rowPayloadFrom(visibleFields)
    // `canSave` already holds a field with an error on screen; this is the
    // contract check, and failing it is the save failing (status "error"). A
    // draft may miss required fields: only the filled ones are checked.
    const filled = validatedFields.filter((field) =>
      hasValue(form.getValues(field.slug)),
    )
    if (!(await validateFields(filled))) {
      throw new Error(m.feedback_row_auto_save_form_error_saving_record())
    }

    await autoSave.mutateAsync({ slug, rowId: rowIdRef.current, data })
  }

  // Publishing in progress or done (#62): the blur of the field unmounted on
  // leaving the screen scheduled an auto-save that arrived after the PUT and turned the
  // record back into `draft`. With the flag, no new auto-save gets through.
  const finalizedRef = React.useRef(false)

  // Auto-save is for drafts: only the new record and the existing draft go through
  // it. A published record only changes on "Salvar" -- the auto-save saved the edit
  // in progress and turned it back into a draft, and "Cancelar" undid nothing.
  const autoSaveEnabled = isNewRecord || isDraft

  const canSaveCallback = (): boolean => {
    if (finalizedRef.current) return false
    if (!autoSaveEnabled) return false
    // A filled field with an error on screen (e-mail, CPF, decimal...: the
    // field validation already ran the shared schema) would only yield a 422.
    const values = form.getValues()
    const invalid = visibleFields.some((field): boolean => {
      if (!hasValue(values[field.slug])) return false
      return form.getFieldState(field.slug).invalid
    })
    if (invalid) return false
    // With an upload in progress the save is postponed: `performSave` leaves without saving,
    // and the indicator said "Salvo" without any PATCH.
    if (isUploading) return false
    // A draft belongs to whoever has a session: the public form visitor only
    // saves on "Salvar", and their auto-save was a 401 PATCH on every blur.
    if (!isAuthenticated) return false
    if (rowIdRef.current) return true
    if (visibleRequiredFields.length === 0) return false
    return visibleRequiredFields.some((field): boolean => {
      const value = form.getValues()[field.slug]
      return hasValue(value)
    })
  }

  const isDirtyCallback = (): boolean => {
    return isDirty
  }

  const { status, lastSavedAt, triggerSave, cancelPending, saveNow } =
    useAutoSave({
      onSave: performSave,
      isDraft,
      canSave: canSaveCallback,
      isDirty: isDirtyCallback,
    })

  // The latest value, written after the render commits: the React Compiler
  // rejects a ref written during render (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
  React.useLayoutEffect(() => {
    triggerSaveRef.current = triggerSave
  })

  // Ensures the parent record exists before adding items to a group.
  // Without a rowId, fires the auto-save (which persists as a draft through the backend)
  // to get the id and enable the group cards.
  const ensureParentRow = async (): Promise<string | undefined> => {
    cancelPending()
    if (rowIdRef.current) return rowIdRef.current
    // Through the auto-save queue: calling the save directly ran in parallel with a
    // save in flight, and both created the draft.
    await saveNow()
    return rowIdRef.current
  }

  // No eager-create: opening "Novo registro" and leaving left an empty
  // draft on the list, the Gantt, the Document and the relationship selector. The
  // draft is born on the first change (blur auto-save), when a group
  // or relationship needs a parent (`ensureParentRow`) or on Salvar.

  // Salvar: every field shown goes through the resolver (required, the
  // configurable rules and the shared schema), with the same message as the
  // per-field validation.
  const validateAndTouch = async (): Promise<boolean> => {
    const valid = await validateFields(validatedFields)
    // Required per relationship side: requires ≥1 link (count reported
    // by the repeater), since the value is not in the form.
    let relationshipMissing = false
    for (const relField of visibleFormRelationshipFields) {
      if (!relField.required) continue
      const count = relationshipLinkCountRef.current[relField.slug] ?? 0
      if (count === 0) relationshipMissing = true
    }
    return valid && !relationshipMissing
  }

  const isRequiredMissing = (): boolean =>
    visibleRequiredFields.some(
      (field): boolean => !hasValue(form.getValues()[field.slug]),
    )

  // Syncs the cache a single time on leaving (instead of on every save): navigates
  // first and invalidates the record afterwards, so the GET goes out only once.
  const finishAndBack = async (): Promise<void> => {
    await leaveRowForm({
      queryClient,
      slug,
      rowId: rowIdRef.current,
      back: onBack,
    })
  }

  const saveAndBack = async (): Promise<void> => {
    cancelPending()
    // Salvar validates the required fields and BLOCKS if invalid (auto-save is the
    // exception that allows a draft). When valid, calls the real create/update
    // that apply the backend guard and publish the record.
    const isValid = await validateAndTouch()
    if (!isValid) {
      setMissingRequired(true)
      return
    }
    setMissingRequired(false)

    // Like the auto-save: a field hidden by a conditional rule does not carry the
    // value typed before it was hidden (PLG-02).
    const payload = rowPayloadFrom(fields)

    // Authenticated: ensures the draft (the form does not create it on open) so that
    // Salvar always publishes through update. The condition stays outside the `try`:
    // compiler 1.0 does not compile a logical expression inside try/catch.
    const needsDraft =
      !rowIdRef.current && isAuthenticated && permissions.can('CREATE_ROW')

    try {
      if (needsDraft) {
        await ensureParentRow()
      }
      finalizedRef.current = true
      cancelPending()
      if (rowIdRef.current) {
        await update.mutateAsync({
          slug,
          rowId: rowIdRef.current,
          data: payload,
        })
      } else {
        // Anonymous flow (public FORM table): creates and publishes directly.
        await create.mutateAsync({ slug, data: payload })
      }
    } catch {
      // Field errors were already applied to the form through the hooks onError.
      // Keeps the user on the form for correction (does not navigate).
      finalizedRef.current = false
      return
    }

    await finishAndBack()
  }

  // Double click on Salvar: `disabled` only arrives with `isPending`, after
  // the draft `await`, and the second click published again.
  const savingRef = React.useRef(false)
  const handleSaveAndBack = async (): Promise<void> => {
    if (savingRef.current) return
    savingRef.current = true
    // No `finally`: compiler 1.0 does not compile `try`/`finally` (BuildHIR).
    try {
      await saveAndBack()
    } catch (error) {
      savingRef.current = false
      throw error
    }
    savingRef.current = false
  }

  const handleFillFields = (data: Record<string, string | null>): void => {
    const fieldSlugs = new Set(fields.map((field) => field.slug))
    for (const [key, value] of Object.entries(data)) {
      if (value === null || !fieldSlugs.has(key)) continue
      form.setValue(key, value)
    }
    triggerSave()
  }

  const saveThenBack = async (): Promise<void> => {
    try {
      await saveNow()
    } catch {
      return
    }
    await finishAndBack()
  }

  const requestBack = (): void => {
    cancelPending()
    // Published record: nothing was saved during the edit. Leaving with a pending
    // change asks before discarding; without a change, it just leaves.
    if (!autoSaveEnabled) {
      if (isDirtyCallback()) {
        requestLeave(null)
        return
      }
      void finishAndBack()
      return
    }
    // A new record that already became a draft: leaving always asks whether to
    // discard or keep. It used to ask only with an empty form, and Cancel with
    // content left an orphan draft without warning (audit 2026-10-26).
    if (isNewRecord && rowIdRef.current) {
      requestDiscard(null)
      return
    }
    // The last field blur scheduled the save, and `cancelPending` above
    // threw it away: going back right after editing lost the edit. Saves through the
    // auto-save queue and only then leaves; if it fails, it stays on the form (the
    // auto-save `onError` already notified).
    if (!rowIdRef.current || !isDirtyCallback()) {
      void finishAndBack()
      return
    }
    void saveThenBack()
  }

  // Lets the header Voltar button (rendered by the parent component)
  // go through the same draft discard guard.
  React.useLayoutEffect(() => {
    if (backGuardRef) backGuardRef.current = requestBack
  })

  // Keeping the draft saves what the Cancel `cancelPending` held back.
  const keepDraftAndBack = (): void => {
    if (isDirtyCallback()) {
      void saveThenBack()
      return
    }
    void finishAndBack()
  }

  const confirmDiscard = async (close: () => void): Promise<void> => {
    const rowId = rowIdRef.current
    // The draft is going away: no save may run after it. A field blur or the
    // unmount flush still saved and hit 404 ROW_NOT_FOUND on the deleted draft
    // ("Erro ao salvar o registro" after discarding, ROW-02).
    finalizedRef.current = true
    cancelPending()
    if (rowId) {
      try {
        await deleteDraft.mutateAsync({ slug, rowId })
      } catch {
        // `onError` already notified. Without REMOVE_ROW the API rejects the discard and the
        // draft stays saved; staying on the alert only trapped the user in it.
      }
    }
    close()
    void onBack?.()
  }

  if (!initialRowId && !permissions.can('CREATE_ROW')) {
    return <AccessDenied />
  }

  if (initialRowId && !permissions.can('UPDATE_ROW')) {
    return <AccessDenied />
  }

  let ensureParentRowIfSession: (() => Promise<string | undefined>) | undefined
  if (isAuthenticated) ensureParentRowIfSession = ensureParentRow

  // "Rascunho salvo" only becomes the missing required notice when something is really
  // missing: the auto-save returns `draft` until "Salvar", with everything filled.
  const requiredStillMissing = isRequiredMissing()
  let displayStatus = status
  if (missingRequired || (status === 'draft' && requiredStillMissing)) {
    displayStatus = 'incomplete'
  }
  // Published without auto-save: the indicator says there is an edit to save, not
  // "Sem alteracoes" with the form touched.
  if (!autoSaveEnabled && isDirty && !missingRequired) {
    displayStatus = 'unsaved'
  }

  return (
    <React.Fragment>
      <div className="shrink-0 px-4 py-2 flex items-center justify-between gap-2 border-b">
        <AutoSaveStatusIndicator
          status={displayStatus}
          lastSavedAt={lastSavedAt}
          isNew={isNewRecord}
        />
        <div className="flex items-center gap-2 shrink-0">
          {isDraft && <Badge variant="warning">{m.common_draft()}</Badge>}
          <ExtensionSlot
            id="table.row.create"
            context={{
              table,
              slug,
              onFillFields: handleFillFields,
            }}
          />
        </div>
      </div>

      <form
        className="flex-1 flex flex-col min-h-0 overflow-auto relative"
        data-testid="auto-save-row-form"
        onSubmit={(e: React.FormEvent<HTMLFormElement>): void => {
          e.preventDefault()
        }}
        // The save fires on leaving any field. React `onBlur` is the DOM
        // `focusout`, so it bubbles up here and a single listener is enough.
        onBlur={(): void => {
          triggerSaveRef.current()
        }}
      >
        {conditionalConfig.status === 'pending' && (
          <div className="flex min-h-40 flex-1 items-center justify-center">
            <Spinner className="opacity-50" />
          </div>
        )}

        {conditionalConfig.status !== 'pending' && (
          <RowFormFields
            form={form}
            fields={visibleFields}
            tableSlug={slug}
            rowId={persistedRowId}
          />
        )}

        {conditionalConfig.status !== 'pending' &&
          visibleFormGroupFields.length > 0 && (
            <FieldGroup className="mt-2 gap-6 border-t px-2 pt-2 pb-4">
              {visibleFormGroupFields.map((groupField): React.JSX.Element => (
                <GroupRowsInline
                  key={groupField._id}
                  tableSlug={slug}
                  rowId={persistedRowId}
                  field={groupField}
                  table={table}
                  // The items already come embedded in the record document.
                  initialItems={readRows(existingRow?.[groupField.slug])}
                  onEnsureParentRow={ensureParentRow}
                />
              ))}
            </FieldGroup>
          )}

        {conditionalConfig.status !== 'pending' &&
          visibleFormRelationshipFields.length > 0 && (
            <FieldGroup className="mt-2 gap-6 border-t px-2 pt-2 pb-4">
              {visibleFormRelationshipFields.map(
                (relField): React.JSX.Element => (
                  <RelationshipRowsInline
                    key={relField._id}
                    field={relField}
                    parentTableSlug={slug}
                    rowId={persistedRowId}
                    canEdit={true}
                    // Anonymous does not create a draft (the auto-save requires a session): without
                    // the callback the repeater asks to save the record first,
                    // instead of a "Criar novo" that has nowhere to hang the item.
                    onEnsureParentRow={ensureParentRowIfSession}
                    onLinkCountChange={(count: number): void =>
                      handleLinkCountChange(relField.slug, count)
                    }
                  />
                ),
              )}
            </FieldGroup>
          )}
      </form>

      {/* Same look as `FormShellFooter`: sidebar background and buttons with the
          same width. It is not the compound because saving here is a handler
          (auto-save + go back), not the submit of a `<form>`. */}
      <PageShellFooter className="bg-sidebar flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="disabled:cursor-not-allowed px-2 cursor-pointer max-w-40 w-full"
          disabled={create.isPending || update.isPending}
          onClick={requestBack}
        >
          <span>{m.common_cancel()}</span>
        </Button>
        <Button
          type="button"
          size="sm"
          className="disabled:cursor-not-allowed px-2 cursor-pointer max-w-40 w-full"
          disabled={create.isPending || update.isPending || isUploading}
          onClick={(): void => {
            void handleSaveAndBack()
          }}
        >
          {(create.isPending || update.isPending) && (
            <Spinner data-icon="inline-start" />
          )}
          <span>{m.common_save()}</span>
        </Button>
      </PageShellFooter>

      <ConfirmDialog
        handle={discardRequest.handle}
        isPending={deleteDraft.isPending}
        onConfirm={(close) => {
          void confirmDiscard(close)
        }}
      >
        <ConfirmDialogHeader>
          <ConfirmDialogTitle>
            {m.rows_row_auto_save_form_discard_draft()}
          </ConfirmDialogTitle>
          <ConfirmDialogDescription>
            {m.rows_row_auto_save_form_record_saved_draft_not_finished()}
          </ConfirmDialogDescription>
        </ConfirmDialogHeader>
        <ConfirmDialogFooter>
          {/* Declining here **also** decides: keep the draft and leave the screen. */}
          <ConfirmDialogCancel onClick={keepDraftAndBack}>
            {m.rows_row_auto_save_form_keep_draft()}
          </ConfirmDialogCancel>
          <ConfirmDialogConfirm>
            {m.rows_row_auto_save_form_discard()}
          </ConfirmDialogConfirm>
        </ConfirmDialogFooter>
      </ConfirmDialog>

      <ConfirmDialog
        handle={leaveRequest.handle}
        isPending={false}
        onConfirm={(close) => {
          close()
          void onBack?.()
        }}
      >
        <ConfirmDialogHeader>
          <ConfirmDialogTitle>
            {m.rows_row_auto_save_form_discard_changes_2()}
          </ConfirmDialogTitle>
          <ConfirmDialogDescription>
            {m.rows_row_auto_save_form_changes_made_record_have_not()}
          </ConfirmDialogDescription>
        </ConfirmDialogHeader>
        <ConfirmDialogFooter>
          <ConfirmDialogCancel>
            {m.rows_row_auto_save_form_keep_editing()}
          </ConfirmDialogCancel>
          <ConfirmDialogConfirm>
            {m.rows_row_auto_save_form_discard_changes()}
          </ConfirmDialogConfirm>
        </ConfirmDialogFooter>
      </ConfirmDialog>
    </React.Fragment>
  )
}
