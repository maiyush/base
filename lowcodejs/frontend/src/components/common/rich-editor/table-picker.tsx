import { useState } from 'react'

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import { onActivateKey } from '#/lib/popup-keys'
import { m } from '#/paraglide/messages.js'

const INIT_SIZE = 6
const MAX_SIZE = 10

type TablePickerProps = {
  readonly children: React.ReactElement
  readonly onInsert: (rows: number, cols: number) => void
}

export function TablePicker({
  children,
  onInsert,
}: TablePickerProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState(INIT_SIZE)
  const [cols, setCols] = useState(INIT_SIZE)
  const [selectedRows, setSelectedRows] = useState(0)
  const [selectedCols, setSelectedCols] = useState(0)

  function onHover(r: number, c: number): void {
    setSelectedRows(r)
    setSelectedCols(c)
    if (r === rows) setRows(Math.min(r + 1, MAX_SIZE))
    if (c === cols) setCols(Math.min(c + 1, MAX_SIZE))
  }

  function onClick(r: number, c: number): void {
    onInsert(r, c)
    setOpen(false)
    setRows(INIT_SIZE)
    setCols(INIT_SIZE)
    setSelectedRows(0)
    setSelectedCols(0)
  }

  return (
    <Popover
      modal
      open={open}
      onOpenChange={setOpen}
    >
      {/* The trigger is the ToolbarButton itself (a `<button>`). */}
      <PopoverTrigger render={children} />
      <PopoverContent
        data-slot="editor-table-picker"
        data-testid="rich-editor-table-picker"
        align="start"
        className="w-auto p-2"
        side="bottom"
      >
        {/* Leaving the grid clears the selection: the label goes back to "Selecione o
            tamanho" instead of keeping the last r x c (which will not be inserted). */}
        <div
          className="flex flex-col gap-1"
          onMouseLeave={() => {
            setSelectedRows(0)
            setSelectedCols(0)
          }}
        >
          {Array.from({ length: rows }, (_, ri) => (
            <div
              key={ri}
              className="flex gap-1"
            >
              {Array.from({ length: cols }, (__, ci) => {
                const r = ri + 1
                const c = ci + 1
                const active = r <= selectedRows && c <= selectedCols
                // A button so the keyboard can reach it: focus plays the role of hover and
                // Enter/Space that of click. The mouse stays on `onMouseDown`.
                return (
                  <button
                    key={ci}
                    type="button"
                    aria-label={m.editor_table_picker_table_x({ r, c })}
                    data-active={active || undefined}
                    className="size-4 rounded-sm border border-border cursor-pointer transition-colors data-active:bg-foreground"
                    onMouseOver={() => onHover(r, c)}
                    onFocus={() => onHover(r, c)}
                    onMouseDown={() => onClick(r, c)}
                    onKeyDown={onActivateKey(() => onClick(r, c))}
                  />
                )
              })}
            </div>
          ))}
          <div className="mt-1 text-center text-xs text-muted-foreground">
            {selectedRows > 0 &&
              selectedCols > 0 &&
              `${selectedRows} x ${selectedCols}`}
            {(selectedRows === 0 || selectedCols === 0) &&
              m.editor_table_picker_select_size()}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
