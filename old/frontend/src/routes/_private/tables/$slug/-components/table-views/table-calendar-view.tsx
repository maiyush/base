import { PlusIcon, WarningIcon } from '@phosphor-icons/react'
import { useRouter } from '@tanstack/react-router'
import React from 'react'
import { toast } from 'sonner'

import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { useIsMobile } from '#/hooks/use-mobile'
import { useSingleFlight } from '#/hooks/use-open-on-request'
import { useTablePermission } from '#/hooks/use-table-permission'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useTableRowCreateMutation,
  useTableRowDeleteMutation,
  useTableRowUpdateMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { replaceById } from '#/lib/by-id'
import {
  normalizeCalendarEvents,
  resolveCalendarFields,
} from '#/lib/calendar-helpers'
import type {
  CalendarEventItem,
  CalendarResolvedFields,
} from '#/lib/calendar-helpers'
import { writeFieldDate } from '#/lib/date-only'
import { createDialogHandle } from '#/lib/dialog-handle'
import { FIELD_TYPE } from '#/lib/entity'
import { handleApiError } from '#/lib/handle-api-error'
import { sortFieldsFor } from '#/lib/layout-pickers'
import { shiftLocalDate } from '#/lib/local-calendar'
import { isFieldShownInContext } from '#/lib/permission'
import { toGroupItems } from '#/lib/row-read'
import { mountRowValue } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type { RowPayload, WorkspaceFieldShowResponse } from '@lowcodejs/shared'

import { useDeepLinkRow } from '../../-use-deep-link-row'
import { useRowListCache } from '../../-use-row-list-cache'
import {
  CalendarAgendaView,
  CalendarEventDialog,
  CalendarMonthView,
  CalendarToolbar,
  CalendarWeekView,
} from '../calendar'
import type { CalendarEventPayload, CalendarViewMode } from '../calendar'
import type { StatefulTableViewProps } from './view-props'

export function TableCalendarView({
  data,
  headers,
  tableSlug,
  table,
  listParams,
}: StatefulTableViewProps): React.JSX.Element {
  const router = useRouter()
  const rowList = useRowListCache(tableSlug, listParams)
  // The write actions follow the table permission, as on the list and on the
  // Kanban: without this the calendar offered create, edit and delete to whoever the
  // API rejects (F9-07).
  const permission = useTablePermission(table)
  const canCreateRow = permission.can('CREATE_ROW')
  const canUpdateRow = permission.can('UPDATE_ROW')
  const canRemoveRow = permission.can('REMOVE_ROW')
  const isMobile = useIsMobile()
  const [viewMode, setViewMode] = React.useState<CalendarViewMode>('week')
  // On mobile, agenda (vertical list) is the default mode; it only does not override if the
  // user already picked a mode manually.
  const [userPickedView, setUserPickedView] = React.useState(false)
  const handleChangeView = (mode: CalendarViewMode): void => {
    setUserPickedView(true)
    setViewMode(mode)
  }
  const [seenMobile, setSeenMobile] = React.useState(false)
  if (seenMobile !== isMobile) {
    setSeenMobile(isMobile)
    if (isMobile && !userPickedView) setViewMode('agenda')
  }
  const [currentDate, setCurrentDate] = React.useState<Date>(() => new Date())
  // edit target: rowId + nonce (forces reopening/remounting the uncontrolled dialog
  // through a clicked ref; see dialog/sheet-pattern).
  const [editTarget, setEditTarget] = React.useState<{
    readonly rowId: string
    readonly nonce: number
  } | null>(null)
  const [editHandle] = React.useState(createDialogHandle)

  // Whoever does not edit opens the record (read only) instead of the dialog.
  const openEvent = (rowId: string): void => {
    if (!canUpdateRow) {
      void router.navigate({
        to: '/tables/$slug/row/$rowId',
        params: { slug: tableSlug, rowId },
      })
      return
    }
    setEditTarget((previous) => ({
      rowId,
      nonce: (previous?.nonce ?? 0) + 1,
    }))
  }

  // Deep link: ?rowId=... opens the event automatically.
  useDeepLinkRow(data, (row) => openEvent(row._id))

  const resolvedFields = resolveCalendarFields(headers, table.layoutFields)

  const baseFieldIds = new Set(
    [
      resolvedFields.titleField,
      resolvedFields.descriptionField,
      resolvedFields.startField,
      resolvedFields.endField,
      resolvedFields.colorField,
      resolvedFields.participantsField,
      resolvedFields.reminderField,
    ]
      .filter((f): f is WorkspaceFieldShowResponse => Boolean(f))
      .map((f) => f._id),
  )
  const extraFields = sortFieldsFor(
    table,
    'form',
    table.fields.filter(
      (field) =>
        !field.trashed &&
        !field.native &&
        !baseFieldIds.has(field._id) &&
        isFieldShownInContext(field, 'form') &&
        field.type !== FIELD_TYPE.REACTION &&
        field.type !== FIELD_TYPE.EVALUATION,
    ),
  )

  const events = normalizeCalendarEvents(data, headers, table.layoutFields)
  const editingEvent =
    events.find((item) => item.rowId === editTarget?.rowId) ?? null

  const createRow = useTableRowCreateMutation({
    onSuccess: async (createdRow) => {
      await rowList.setRows((prev) => [
        createdRow,
        ...prev.filter((r) => r._id !== createdRow._id),
      ])
      toast.success(
        m.views_table_calendar_view_appointment_created_successfully(),
      )
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_table_calendar_view_error_creating_appointment(),
      })
    },
  })

  const updateRow = useTableRowUpdateMutation({
    onSuccess: async (updatedRow) => {
      await rowList.setRows((prev) => replaceById(prev, updatedRow))
      toast.success(
        m.views_table_calendar_view_appointment_updated_successfully(),
      )
    },
    onError(error) {
      toast.error(m.views_table_calendar_view_error_updating_appointment(), {
        description: error.message,
      })
    },
  })

  const singleDelete = useSingleFlight()
  const deleteRow = useTableRowDeleteMutation({
    onSuccess: async (_data, { rowId }, _onMutateResult, { client }) => {
      await rowList.setRows((prev) => prev.filter((row) => row._id !== rowId))
      await invalidateResources(client, [['rows', tableSlug]])
      toast.success(
        m.views_table_calendar_view_appointment_deleted_successfully(),
      )
    },
    onError() {
      toast.error(m.views_table_calendar_view_error_deleting_appointment())
    },
  })

  const baseExtra: Array<WorkspaceFieldShowResponse> = [
    resolvedFields.participantsField,
    resolvedFields.reminderField,
  ].filter((f): f is WorkspaceFieldShowResponse => Boolean(f))
  const allExtraFields = [...baseExtra, ...extraFields]

  const buildCalendarPayload = (
    fieldsMap: CalendarResolvedFields,
    payload: CalendarEventPayload,
  ): RowPayload => {
    const dataPayload: RowPayload = {}

    if (fieldsMap.titleField)
      dataPayload[fieldsMap.titleField.slug] = payload.title
    if (fieldsMap.descriptionField) {
      dataPayload[fieldsMap.descriptionField.slug] = payload.description || null
    }
    if (fieldsMap.startField)
      dataPayload[fieldsMap.startField.slug] = writeFieldDate(
        payload.start,
        fieldsMap.startField.format,
      )
    if (fieldsMap.endField)
      dataPayload[fieldsMap.endField.slug] = writeFieldDate(
        payload.end,
        fieldsMap.endField.format,
      )
    if (fieldsMap.colorField) {
      const colorIds: Array<string> = []
      if (payload.colorOptionId) colorIds.push(payload.colorOptionId)
      dataPayload[fieldsMap.colorField.slug] = colorIds
    }

    for (const field of allExtraFields) {
      if (!(field.slug in payload.extraValues)) continue
      // The reminder is a FIELD_GROUP: `mountRowValue` has no branch for it
      // and turned it into text ("[object Object]"), which the API rejected
      // with 422 "Deve ser uma lista de objetos".
      if (field.type === FIELD_TYPE.FIELD_GROUP) {
        dataPayload[field.slug] = toGroupItems(payload.extraValues[field.slug])
        continue
      }
      dataPayload[field.slug] = mountRowValue(
        payload.extraValues[field.slug],
        field,
      )
    }

    return dataPayload
  }

  const handleSelectEvent = (event: CalendarEventItem): void => {
    openEvent(event.rowId)
  }

  const handlePrevious = (): void => {
    setCurrentDate((value) => {
      if (viewMode === 'month') return shiftLocalDate(value, { months: -1 })
      return shiftLocalDate(value, { weeks: -1 })
    })
  }

  const handleNext = (): void => {
    setCurrentDate((value) => {
      if (viewMode === 'month') return shiftLocalDate(value, { months: 1 })
      return shiftLocalDate(value, { weeks: 1 })
    })
  }

  const removeEvent = (onDone: () => void): void => {
    if (!editingEvent) return
    const { rowId } = editingEvent
    // The dialog isPending only locks the button after the render: the second
    // click of a double click arrived first and sent another DELETE.
    singleDelete((release) => {
      deleteRow.mutate(
        { slug: tableSlug, rowId, trashFirst: true },
        { onSuccess: onDone, onSettled: release },
      )
    })
  }
  let deleteEvent: ((onDone: () => void) => void) | undefined
  if (canRemoveRow) deleteEvent = removeEvent

  const missingRequired =
    !resolvedFields.titleField ||
    !resolvedFields.startField ||
    !resolvedFields.endField

  // Only opens when the edit dialog is mounted (see the JSX below): without a
  // required field, or with the event outside the list, `open` hit a handle
  // without a root and Base UI warned in the console.
  const canOpenEdit = !missingRequired && editingEvent !== null
  React.useEffect(
    function openEditDialog() {
      if (editTarget && canOpenEdit) editHandle.open(null)
    },
    [editTarget, canOpenEdit, editHandle],
  )

  return (
    <div
      className="flex h-full min-h-0 flex-col"
      data-testid="table-calendar-view"
    >
      <CalendarToolbar
        currentDate={currentDate}
        viewMode={viewMode}
        onPrevious={handlePrevious}
        onNext={handleNext}
        onToday={() => setCurrentDate(new Date())}
        onChangeView={handleChangeView}
        onSelectDate={setCurrentDate}
      />

      <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <div className="min-w-0 truncate text-xs text-muted-foreground">
          {table.name}
          <span className="hidden sm:inline">
            {' '}
            {m.views_table_calendar_view_click_appointment_edit()}
          </span>
        </div>
        {!missingRequired && canCreateRow && (
          <CalendarEventDialog
            mode="create"
            fields={resolvedFields}
            event={null}
            isPending={createRow.status === 'pending'}
            extraFields={extraFields}
            tableSlug={tableSlug}
            table={table}
            onSubmit={async (payload) => {
              await createRow.mutateAsync({
                slug: tableSlug,
                data: buildCalendarPayload(resolvedFields, payload),
              })
            }}
            // The trigger already is a <button>: the Button goes through `render`, not
            // as a child (a button inside a button breaks hydration).
            render={
              <Button
                type="button"
                size="sm"
                className="shadow-none"
              />
            }
          >
            <PlusIcon data-icon="inline-start" />
            <span>{m.views_table_calendar_view_new_appointment()}</span>
          </CalendarEventDialog>
        )}
      </div>

      {missingRequired && (
        <div className="p-4">
          <Alert variant="warning">
            <WarningIcon />
            <AlertDescription>
              {m.views_table_calendar_view_required_fields_calendar_template_not()}
            </AlertDescription>
          </Alert>
        </div>
      )}
      {!missingRequired && (
        <div className="min-h-0 flex-1">
          {viewMode === 'agenda' && (
            <CalendarAgendaView
              events={events}
              onSelectEvent={handleSelectEvent}
            />
          )}
          {viewMode === 'month' && (
            <CalendarMonthView
              currentDate={currentDate}
              events={events}
              onSelectEvent={handleSelectEvent}
            />
          )}
          {viewMode === 'week' && (
            <CalendarWeekView
              currentDate={currentDate}
              events={events}
              onSelectEvent={handleSelectEvent}
            />
          )}
        </div>
      )}

      {!missingRequired && editTarget && editingEvent && (
        <CalendarEventDialog
          key={editTarget.nonce}
          handle={editHandle}
          mode="edit"
          fields={resolvedFields}
          event={editingEvent}
          isPending={
            updateRow.status === 'pending' || deleteRow.status === 'pending'
          }
          extraFields={extraFields}
          tableSlug={tableSlug}
          table={table}
          onSubmit={async (payload) => {
            await updateRow.mutateAsync({
              slug: tableSlug,
              rowId: editingEvent.rowId,
              data: buildCalendarPayload(resolvedFields, payload),
            })
          }}
          onDelete={deleteEvent}
          onOpenRecord={(row) => {
            // Closes the dialog before leaving: it stayed over the screen while the
            // record route loaded, and a Back midway left it open.
            editHandle.close()
            void router.navigate({
              to: '/tables/$slug/row/$rowId',
              params: { slug: tableSlug, rowId: row._id },
            })
          }}
        />
      )}
    </div>
  )
}
