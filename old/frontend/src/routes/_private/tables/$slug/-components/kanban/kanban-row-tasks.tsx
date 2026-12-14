import { PlusIcon, TrashIcon } from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import { Input } from '#/components/ui/input'
import { Item, ItemActions, ItemGroup } from '#/components/ui/item'
import { useFocusOnMount } from '#/hooks/use-focus-on-mount'
import { isTaskDone } from '#/lib/kanban-helpers'
import { m } from '#/paraglide/messages.js'
import type { RowFieldGroupItem } from '@lowcodejs/shared'

export function KanbanRowTasksSection({
  tasks,
  taskTitle,
  onTaskTitleChange,
  onTaskToggle,
  onTaskDelete,
  editingTaskIndex,
  editingTaskTitle,
  onTaskEditStart,
  onTaskEditChange,
  onTaskEditCancel,
  onTaskEditSave,
  onTaskAdd,
}: {
  readonly tasks: ReadonlyArray<RowFieldGroupItem>
  readonly taskTitle: string
  readonly onTaskTitleChange: (value: string) => void
  readonly onTaskToggle: (index: number) => void
  readonly onTaskDelete: (index: number) => void
  readonly editingTaskIndex: number | null
  readonly editingTaskTitle: string
  readonly onTaskEditStart: (index: number, title: string) => void
  readonly onTaskEditChange: (value: string) => void
  readonly onTaskEditCancel: () => void
  readonly onTaskEditSave: (index: number) => void
  readonly onTaskAdd: () => void
}): React.JSX.Element {
  const focusOnMount = useFocusOnMount<HTMLInputElement>()
  return (
    <section
      data-slot="kanban-row-tasks"
      data-testid="kanban-row-tasks"
      className="mt-6 flex flex-col gap-3"
    >
      <h3 className="text-sm font-semibold">
        {m.views_kanban_row_tasks_tasks()}
      </h3>
      <ItemGroup className="gap-2">
        {tasks.map((task, index) => (
          <Item
            key={index}
            role="listitem"
            variant="outline"
            size="xs"
            className="flex-nowrap bg-background"
          >
            <Checkbox
              checked={isTaskDone(task)}
              onCheckedChange={() => onTaskToggle(index)}
              aria-label={
                String(task.titulo || '') ||
                m.views_kanban_row_tasks_task({ value: String(index + 1) })
              }
            />
            {editingTaskIndex === index && (
              <div className="flex-1 flex items-center gap-2">
                <Input
                  value={editingTaskTitle}
                  aria-label={m.views_kanban_row_tasks_edit_task()}
                  onChange={(event) => onTaskEditChange(event.target.value)}
                  // Leaving the field saves; Escape discards. No buttons.
                  onBlur={() => onTaskEditSave(index)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      onTaskEditSave(index)
                    }
                    if (event.key === 'Escape') {
                      event.preventDefault()
                      // The Esc belongs to the task: bubbling up, it closed the card
                      // dialog along with the edit.
                      event.stopPropagation()
                      onTaskEditCancel()
                    }
                  }}
                  ref={focusOnMount}
                />
              </div>
            )}
            {editingTaskIndex !== index && (
              <Button
                type="button"
                variant="ghost"
                className="h-auto flex-1 justify-start whitespace-normal p-0 text-left font-normal hover:bg-transparent cursor-pointer"
                onDoubleClick={() =>
                  onTaskEditStart(index, String(task.titulo || ''))
                }
              >
                {task.titulo || '-'}
              </Button>
            )}
            <ItemActions>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="cursor-pointer text-muted-foreground hover:text-destructive"
                onClick={() => onTaskDelete(index)}
                aria-label={m.views_kanban_row_tasks_delete_task()}
              >
                <TrashIcon />
              </Button>
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>
      <KanbanTaskAddInput
        value={taskTitle}
        onChange={onTaskTitleChange}
        onAdd={onTaskAdd}
      />
    </section>
  )
}

/** "Nova tarefa" + Adicionar; Enter adds, as in every task list. */
export function KanbanTaskAddInput({
  value,
  onChange,
  onAdd,
}: {
  readonly value: string
  readonly onChange: (value: string) => void
  readonly onAdd: () => void
}): React.JSX.Element {
  return (
    <div className="flex gap-2">
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          onAdd()
        }}
        placeholder={m.views_kanban_row_tasks_new_task()}
        aria-label={m.views_kanban_row_tasks_new_task()}
      />
      <Button
        type="button"
        onClick={onAdd}
        className="cursor-pointer"
      >
        <PlusIcon data-icon="inline-start" />
        <span>{m.common_add()}</span>
      </Button>
    </div>
  )
}
