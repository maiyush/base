import React from 'react'
import type { UseFormReturn } from 'react-hook-form'

import {
  buildDefaultValuesFromRow,
  buildQuickFieldPayload,
} from '#/lib/kanban-helpers'
import type { FieldMap, KanbanEditTarget } from '#/lib/kanban-helpers'
import { buildRowPayload, buildUpdateRowDefaultValues } from '#/lib/table'
import type { RowValues } from '#/lib/table'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import type { SaveRow } from './kanban-row-dialog-types'
import { useRowDraftForm } from './use-row-draft-form'

type UseKanbanRowEditingParams = {
  readonly row: WorkspaceRowShowResponse
  readonly fields: FieldMap
  readonly quickFields: Array<WorkspaceFieldShowResponse>
  readonly editableFields: Array<WorkspaceFieldShowResponse>
  readonly initialEditTarget: KanbanEditTarget | null | undefined
  readonly saveRow: SaveRow
}

export type KanbanRowEditing = {
  readonly editTarget: KanbanEditTarget | null
  readonly setEditTarget: React.Dispatch<
    React.SetStateAction<KanbanEditTarget | null>
  >
  readonly editingFieldSlug: string | null
  readonly setEditingFieldSlug: React.Dispatch<
    React.SetStateAction<string | null>
  >
  readonly quickForm: UseFormReturn<RowValues>
  readonly extraForm: UseFormReturn<RowValues>
  readonly onValidQuick: (value: RowValues) => Promise<void>
  readonly onValidExtra: (value: RowValues) => Promise<void>
  readonly handleStartEditingField: (slug: string) => void
}

/**
 * The inline editors of the card: the quick one (members, dates, list) and the
 * field one (title, description, attachments, extras), each with its draft form
 * and the commit that saves only the field that was touched.
 */
export function useKanbanRowEditing({
  row,
  fields,
  quickFields,
  editableFields,
  initialEditTarget,
  saveRow,
}: UseKanbanRowEditingParams): KanbanRowEditing {
  const [editTarget, setEditTarget] = React.useState<KanbanEditTarget | null>(
    initialEditTarget ?? null,
  )
  const [editingFieldSlug, setEditingFieldSlug] = React.useState<string | null>(
    null,
  )
  // The commit happens before the await and the editor only collapses afterwards: without these,
  // two outside clicks in a row would fire the same PUT twice.
  const isCommittingQuickRef = React.useRef(false)
  const isCommittingExtraRef = React.useRef(false)

  // Another target requested from outside (the board is not modal) opens that target, during
  // render ("adjust state when a prop changes").
  const [seenInitialEditTarget, setSeenInitialEditTarget] =
    React.useState(initialEditTarget)
  if (seenInitialEditTarget !== initialEditTarget) {
    setSeenInitialEditTarget(initialEditTarget)
    setEditTarget(initialEditTarget ?? null)
  }

  const quickForm = useRowDraftForm(buildDefaultValuesFromRow(row, quickFields))

  const quickFieldByTarget = {
    members: fields.members,
    start: fields.startDate,
    due: fields.dueDate,
    list: fields.list,
  }

  // react-hook-form `formState` is a proxy: it only computes `dirtyFields`
  // when someone reads that key during a render. Without this read the per-field dirty
  // would always be empty and NO field would save.
  const quickDirtyFields = quickForm.formState.dirtyFields

  async function onValidQuick(value: RowValues): Promise<void> {
    const target = editTarget
    if (!row || !target) return
    if (isCommittingQuickRef.current) return
    const field = quickFieldByTarget[target]
    if (!field) return
    // Saves only the open field. Writing all four on every save resent the old
    // members/dates value over a change made elsewhere on the board
    // (the quickForm only reseeds on [rowId, quickFields.length]).
    // Without the dirty check, opening a field and clicking outside without touching it would already fire a PUT,
    // touching `updater`/`updatedAt` and running the backend `afterSave` hooks.
    if (!quickDirtyFields[field.slug]) {
      setEditTarget(null)
      return
    }

    isCommittingQuickRef.current = true
    // No `finally`: compiler 1.0 does not compile `try`/`finally` (BuildHIR).
    try {
      await saveRow({
        [field.slug]: buildQuickFieldPayload(field, value[field.slug]),
      })
    } catch (error) {
      isCommittingQuickRef.current = false
      throw error
    }
    isCommittingQuickRef.current = false

    quickForm.reset(value)
    // If the user already opened another field while the PUT ran, does not close theirs.
    setEditTarget((current) => {
      if (current === target) return null
      return current
    })
  }

  const extraForm = useRowDraftForm(
    buildUpdateRowDefaultValues(row, editableFields),
  )

  // Read in render on purpose: it subscribes the form to `dirtyFields`, which
  // react-hook-form only tracks once something reads it (formState is a Proxy).
  const extraDirtyFields = extraForm.formState.dirtyFields

  async function onValidExtra(value: RowValues): Promise<void> {
    const slug = editingFieldSlug
    if (!row || !slug) return
    if (isCommittingExtraRef.current) return
    const field = editableFields.find(
      (editableField) => editableField.slug === slug,
    )
    if (!field) return
    // Live state too: the text the editor handed over on the blur below is in
    // the form, but no render has seen it yet.
    if (
      !extraDirtyFields[field.slug] &&
      !extraForm.getFieldState(field.slug).isDirty
    ) {
      setEditingFieldSlug(null)
      return
    }

    const payload = buildRowPayload({ [field.slug]: value[field.slug] }, [
      field,
    ])
    isCommittingExtraRef.current = true
    // No `finally`: compiler 1.0 does not compile `try`/`finally` (BuildHIR).
    try {
      await saveRow(payload)
    } catch (error) {
      isCommittingExtraRef.current = false
      throw error
    }
    isCommittingExtraRef.current = false

    extraForm.reset(value)
    setEditingFieldSlug((current) => {
      if (current === slug) return null
      return current
    })
  }

  const [seenEditableFieldCount, setSeenEditableFieldCount] = React.useState(
    editableFields.length,
  )
  if (seenEditableFieldCount !== editableFields.length) {
    setSeenEditableFieldCount(editableFields.length)
    setEditingFieldSlug(null)
  }

  function handleStartEditingField(slug: string): void {
    // Reopening the field that is ALREADY open would reseed the form from the `row`
    // not updated yet and the next commit would save the old value over
    // what the user just typed. The title button stays clickable
    // with the editor open, so that path is reachable.
    if (editingFieldSlug === slug) return
    extraForm.reset(buildUpdateRowDefaultValues(row, editableFields))
    setEditingFieldSlug(slug)
  }

  return {
    editTarget,
    setEditTarget,
    editingFieldSlug,
    setEditingFieldSlug,
    quickForm,
    extraForm,
    onValidQuick,
    onValidExtra,
    handleStartEditingField,
  }
}
