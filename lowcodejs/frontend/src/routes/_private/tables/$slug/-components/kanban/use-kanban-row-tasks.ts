import React from 'react'
import { toast } from 'sonner'

import { getTaskCompletionPercent, isTaskDone } from '#/lib/kanban-helpers'
import { m } from '#/paraglide/messages.js'
import type {
  RowFieldGroupItem,
  RowPayload,
  WorkspaceFieldShowResponse,
} from '@lowcodejs/shared'

import type { SaveRow } from './kanban-row-dialog-types'

type UseKanbanRowTasksParams = {
  readonly tasksField: WorkspaceFieldShowResponse | undefined
  readonly progressField: WorkspaceFieldShowResponse | undefined
  readonly tasks: Array<RowFieldGroupItem>
  readonly tasksLoaded: boolean
  readonly saveRow: SaveRow
}

type KanbanRowTasks = {
  readonly taskTitle: string
  readonly setTaskTitle: (value: string) => void
  readonly editingTaskIndex: number | null
  readonly editingTaskTitle: string
  readonly setEditingTaskTitle: (value: string) => void
  readonly clearTaskEditing: () => void
  readonly handleTaskToggle: (index: number) => Promise<void>
  readonly handleTaskAdd: () => Promise<void>
  readonly handleTaskEditStart: (index: number, taskTitleValue: string) => void
  readonly handleTaskEditCancel: () => void
  readonly handleTaskEditSave: (index: number) => Promise<void>
  readonly handleTaskDelete: (index: number) => Promise<void>
}

/** The card task list: the add/edit drafts and every save that rewrites the group. */
export function useKanbanRowTasks({
  tasksField,
  progressField,
  tasks,
  tasksLoaded,
  saveRow,
}: UseKanbanRowTasksParams): KanbanRowTasks {
  const [taskTitle, setTaskTitle] = React.useState('')
  const [editingTaskIndex, setEditingTaskIndex] = React.useState<number | null>(
    null,
  )
  const [editingTaskTitle, setEditingTaskTitle] = React.useState('')
  // The task saves on its own input blur. Closing the edit
  // unmounts that input, and the unmount `focusout` would reenter the save: a
  // second identical save on commit, or an undue save on Escape.
  // Whoever closes marks it here; the next blur consumes the mark and does nothing.
  const skipTaskBlurRef = React.useRef(false)

  /** Saves the task list and the progress it yields. */
  const saveTasks = async (
    field: WorkspaceFieldShowResponse,
    updated: Array<RowFieldGroupItem>,
  ): Promise<void> => {
    // update data is dynamic (low-code payload by slug).
    const progressData: RowPayload = {}
    if (progressField) {
      progressData[progressField.slug] = String(
        getTaskCompletionPercent(updated),
      )
    }
    await saveRow({
      [field.slug]: updated,
      ...progressData,
    })
  }

  const handleTaskToggle = async (index: number): Promise<void> => {
    if (!tasksField) return
    const updated = tasks.map((task, i) => {
      if (i !== index) return task
      let doneValue = ['sim']
      if (isTaskDone(task)) {
        doneValue = ['nao']
      }
      return {
        ...task,
        realizado: doneValue,
      }
    })
    await saveTasks(tasksField, updated)
  }

  const handleTaskAdd = async (): Promise<void> => {
    if (!tasksField || !taskTitle.trim()) return
    // Rewrites the whole array from memory: with the listing partial row
    // that would erase the existing tasks. See `handleCommentAdd`.
    if (!tasksLoaded) {
      toast.error(m.views_kanban_row_dialog_tasks_still_loading(), {
        description: m.views_kanban_row_dialog_wait_card_finish_opening_add(),
      })
      return
    }
    const updated = [
      ...tasks,
      {
        titulo: taskTitle.trim(),
        realizado: ['nao'],
      },
    ]
    await saveTasks(tasksField, updated)
    setTaskTitle('')
  }

  const handleTaskEditStart = (index: number, taskTitleValue: string): void => {
    // The Esc skip waits for the blur of the field leaving, but the browser does not fire
    // blur on a removed element: the flag stayed armed and the Enter of the next
    // edit was swallowed without saving.
    skipTaskBlurRef.current = false
    setEditingTaskIndex(index)
    setEditingTaskTitle(taskTitleValue)
  }

  const clearTaskEditing = (): void => {
    setEditingTaskIndex(null)
    setEditingTaskTitle('')
  }

  const handleTaskEditCancel = (): void => {
    skipTaskBlurRef.current = true
    clearTaskEditing()
  }

  const handleTaskEditSave = async (index: number): Promise<void> => {
    if (skipTaskBlurRef.current) {
      skipTaskBlurRef.current = false
      return
    }
    if (!tasksField) return
    const nextTitle = editingTaskTitle.trim()
    // An empty title does not save and does not mark the skip either: the unmount blur
    // reenters here, falls into this same branch and stops.
    if (!nextTitle) {
      clearTaskEditing()
      return
    }
    const updated = tasks.map((task, i) => {
      if (i !== index) return task
      return {
        ...task,
        titulo: nextTitle,
      }
    })
    await saveTasks(tasksField, updated)
    handleTaskEditCancel()
  }

  const handleTaskDelete = async (index: number): Promise<void> => {
    if (!tasksField) return
    const updated = tasks.filter((_, i) => i !== index)
    await saveTasks(tasksField, updated)
  }

  return {
    taskTitle,
    setTaskTitle,
    editingTaskIndex,
    editingTaskTitle,
    setEditingTaskTitle,
    clearTaskEditing,
    handleTaskToggle,
    handleTaskAdd,
    handleTaskEditStart,
    handleTaskEditCancel,
    handleTaskEditSave,
    handleTaskDelete,
  }
}
