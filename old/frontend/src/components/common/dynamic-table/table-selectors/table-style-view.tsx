import {
  CalendarIcon,
  ChartBarHorizontalIcon,
  ChatCircleIcon,
  FolderIcon,
  ListIcon,
  SidebarIcon,
  SquaresFourIcon,
  TreeStructureIcon,
} from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Spinner } from '#/components/ui/spinner'
import { useTablePermission } from '#/hooks/use-table-permission'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useTableUpdateMutation } from '#/integrations/tanstack-query/mutations/table'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { TABLE_STYLE } from '#/lib/entity'
import { TABLE_STYLE_OPTIONS } from '#/lib/labels'
import { getAllowedTableStyles } from '#/lib/table-style'
import { m } from '#/paraglide/messages.js'
import type { ValueOf } from '@lowcodejs/shared'

/** Trigger icon per style; a style without an icon draws none. */
const STYLE_ICON: Partial<Record<ValueOf<typeof TABLE_STYLE>, Icon>> = {
  [TABLE_STYLE.GALLERY]: SquaresFourIcon,
  [TABLE_STYLE.LIST]: ListIcon,
  [TABLE_STYLE.DOCUMENT]: TreeStructureIcon,
  [TABLE_STYLE.KANBAN]: SquaresFourIcon,
  [TABLE_STYLE.FORUM]: ChatCircleIcon,
  [TABLE_STYLE.CARD]: SidebarIcon,
  [TABLE_STYLE.MOSAIC]: SquaresFourIcon,
  [TABLE_STYLE.CALENDAR]: CalendarIcon,
  [TABLE_STYLE.GANTT]: ChartBarHorizontalIcon,
  [TABLE_STYLE.FILES]: FolderIcon,
}

type TableStyleViewDropdownProps = {
  readonly slug: string
}

export function TableStyleViewDropdown({
  slug,
}: TableStyleViewDropdownProps): React.JSX.Element | null {
  const table = useQuery(tableQueryOptions(slug))
  const permission = useTablePermission(table.data)

  // The hook must be called before any conditional return
  const update = useTableUpdateMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      // Through `.all`, and with `await`: the table list and detail keep the
      // same `style`, and returning the promise keeps the button disabled until the
      // screen is really fresh.
      await invalidateResources(client, [['tables']])
    },
    onError() {
      toast.error(m.kit_table_style_view_error_updating_table_style())
    },
  })

  if (!permission.can('UPDATE_TABLE')) return null

  const handleStyleChange = (style: ValueOf<typeof TABLE_STYLE>): void => {
    if (!table.data) return

    update.mutate({
      routeSlug: slug,
      name: table.data.name,
      description: table.data.description ?? null,
      logo: table.data.logo?._id ?? null,
      style,
      fieldOrderList: table.data.fieldOrderList ?? [],
      fieldOrderForm: table.data.fieldOrderForm ?? [],
      fieldOrderFilter: table.data.fieldOrderFilter ?? [],
      fieldOrderDetail: table.data.fieldOrderDetail ?? [],
      order: (table.data.order?.field && table.data.order) || null,
      methods: table.data.methods,
      layoutFields: table.data.layoutFields,
    })
  }

  const currentStyle = table.data?.style ?? TABLE_STYLE.LIST
  let CurrentStyleIcon: Icon | undefined = undefined
  if (table.status === 'success') CurrentStyleIcon = STYLE_ICON[currentStyle]

  const isDisabled =
    (table.status === 'success' && table.data.fields.length === 0) ||
    table.status === 'pending' ||
    update.status === 'pending'

  const allowedStyles = getAllowedTableStyles(table.data)

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        render={
          <Button
            size="sm"
            className="shadow-none"
            variant="outline"
          />
        }
        disabled={isDisabled}
      >
        {update.status === 'pending' && <Spinner data-icon="inline-start" />}
        {update.status !== 'pending' && CurrentStyleIcon && (
          <CurrentStyleIcon data-icon="inline-start" />
        )}

        <span>{m.kit_table_style_view_display()}</span>
      </DropdownMenuTrigger>

      {table.status === 'success' && (
        <DropdownMenuContent
          data-slot="table-style-view"
          data-testid="table-style-view"
          className="max-w-xs"
        >
          {/* `closeOnClick`: in Base UI the RadioItem leaves the menu open by
              default, and picking the display did not close the menu. */}
          <DropdownMenuRadioGroup
            value={currentStyle}
            onValueChange={handleStyleChange}
          >
            {TABLE_STYLE_OPTIONS.filter((option) =>
              allowedStyles.includes(option.value),
            ).map((option) => {
              const StyleIcon = STYLE_ICON[option.value]
              return (
                <DropdownMenuRadioItem
                  key={option.value}
                  closeOnClick
                  value={option.value}
                >
                  {StyleIcon && <StyleIcon />}
                  <span>{option.label}</span>
                </DropdownMenuRadioItem>
              )
            })}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      )}
    </DropdownMenu>
  )
}
