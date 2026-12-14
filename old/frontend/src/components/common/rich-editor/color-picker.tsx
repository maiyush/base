import { useState } from 'react'

import { Button } from '#/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import { Toggle } from '#/components/ui/toggle'
import { readStoredJson, storeKey, writeStoredJson } from '#/lib/local-store'
import { isUnknownList, textItems } from '#/lib/payload-guard'
import { m } from '#/paraglide/messages.js'

const COLORS: ReadonlyArray<string> = [
  '#000000',
  '#434343',
  '#666666',
  '#999999',
  '#b7b7b7',
  '#cccccc',
  '#d9d9d9',
  '#efefef',
  '#f3f3f3',
  '#ffffff',
  '#980000',
  '#ff0000',
  '#ff9900',
  '#ffff00',
  '#00ff00',
  '#00ffff',
  '#4a86e8',
  '#0000ff',
  '#9900ff',
  '#ff00ff',
  '#e6b8af',
  '#f4cccc',
  '#fce5cd',
  '#fff2cc',
  '#d9ead3',
  '#d0e0e3',
  '#c9daf8',
  '#cfe2f3',
  '#d9d2e9',
  '#ead1dc',
  '#dd7e6b',
  '#ea9999',
  '#f9cb9c',
  '#ffe599',
  '#b6d7a8',
  '#a2c4c9',
  '#a4c2f4',
  '#9fc5e8',
  '#b4a7d6',
  '#d5a6bd',
  '#cc4125',
  '#e06666',
  '#f6b26b',
  '#ffd966',
  '#93c47d',
  '#76a5af',
  '#6d9eeb',
  '#6fa8dc',
  '#8e7cc3',
  '#c27ba0',
]

/**
 * The recent colors stored in the browser. `localStorage` is outside data:
 * only a list of strings passes.
 */
function readRecentColors(storageKey: string): Array<string> {
  return textItems(readStoredJson(storageKey, [], isUnknownList))
}

type ColorPickerProps = {
  readonly children: React.ReactElement
  readonly onChange?: (color: string | undefined) => void
  readonly value?: string
  readonly highlight?: boolean
}

export function ColorPicker({
  children,
  onChange,
  value,
  highlight = false,
}: ColorPickerProps): React.JSX.Element {
  const [open, setOpen] = useState(false)

  let storageKey = storeKey('editor-recent-colors')
  if (highlight) {
    storageKey = storeKey('editor-recent-highlight')
  }

  const [recentColors, setRecentColors] = useState<Array<string>>(() =>
    readRecentColors(storageKey),
  )

  const addRecentColor = (color: string): void => {
    setRecentColors((prev) => {
      const next = [color, ...prev.filter((c) => c !== color)].slice(0, 10)
      writeStoredJson(storageKey, next)
      return next
    })
  }

  const chunkedColors: Array<Array<string>> = []
  for (let i = 0; i < COLORS.length; i += 10) {
    chunkedColors.push(COLORS.slice(i, i + 10))
  }

  function pickColor(color: string | undefined): void {
    onChange?.(color)
    if (color) addRecentColor(color)
    setOpen(false)
  }

  return (
    // `modal` moves focus to the popup: Esc reaches the Popover, which closes
    // through `onOpenChange` (Root renders no DOM, the data-* go on Content).
    <Popover
      modal
      open={open}
      onOpenChange={setOpen}
    >
      {/* The trigger is the ToolbarButton itself (a `<button>`). */}
      <PopoverTrigger render={children} />
      <PopoverContent
        data-slot="editor-color-picker"
        data-testid="rich-editor-color-picker"
        align="start"
        className="w-auto p-2"
        side="bottom"
      >
        <div className="flex flex-col gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="justify-start"
            onClick={() => pickColor(undefined)}
          >
            <span className="size-4 rounded border border-border bg-background" />
            {highlight && m.editor_color_picker_no_highlight()}
            {!highlight && m.editor_color_picker_default_color()}
          </Button>

          {chunkedColors.map((row, ri) => (
            <div
              key={ri}
              className="flex gap-0.5"
            >
              {row.map((color) => (
                // Design system Toggle: `aria-pressed` and focus come from it, and
                // not from a hand-built <button>. `after:hidden`: in a 20 px grid the
                // kit's 44 px touch area reached the next swatches, and a click on one
                // color picked its neighbor (RTE-02; DECISIONS #47 names this risk).
                <Toggle
                  key={color}
                  className="size-5 min-w-0 rounded-sm after:hidden border border-transparent p-0 hover:border-border hover:bg-transparent data-pressed:bg-transparent"
                  style={{ backgroundColor: color }}
                  // A swatch with only a background color had no accessible name (#56).
                  aria-label={m.editor_color_picker_color({ color })}
                  pressed={color === value}
                  title={color}
                  onPressedChange={() => pickColor(color)}
                >
                  {color === value && (
                    <svg
                      viewBox="0 0 18 18"
                      className="mx-auto"
                      fill="white"
                    >
                      <path d="M21,7L9,19L3.5,13.5L4.91,12.09L9,16.17L19.59,5.59L21,7Z" />
                    </svg>
                  )}
                </Toggle>
              ))}
            </div>
          ))}

          {recentColors.length > 0 && (
            <>
              <span className="text-xs text-muted-foreground mt-1">
                {m.editor_color_picker_recent()}
              </span>
              <div className="flex gap-0.5">
                {recentColors.map((color, i) => (
                  <Button
                    key={i}
                    variant="ghost"
                    size="icon-xs"
                    // `after:hidden`, as in the grid above.
                    className="size-5 rounded-sm border border-transparent p-0 after:hidden hover:border-border"
                    style={{ backgroundColor: color }}
                    aria-label={m.editor_color_picker_recent_color({ color })}
                    title={color}
                    onClick={() => pickColor(color)}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
