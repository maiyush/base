import {
  ArrowSquareOutIcon,
  GearIcon,
  HouseIcon,
  ListIcon,
} from '@phosphor-icons/react'

import {
  DescriptionCard,
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { Picture } from '#/components/common/picture'
import { RichText } from '#/components/common/rich-text'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
} from '#/components/ui/item'
import { cn } from '#/lib/cn'
import { MENU_ITEM_TYPE } from '#/lib/entity'
import { MENU_ITEM_TYPE_OPTIONS, optionLabel } from '#/lib/labels'
import { menuRefName } from '#/lib/menu/menu-ref'
import { m } from '#/paraglide/messages.js'
import { isSafeHref } from '@lowcodejs/shared'
import type { AdministratorMenuShowResponse } from '@lowcodejs/shared'

/** The menu icon as a thumbnail: on the detail and on the form preview. */
export function MenuIconPreview({
  src,
  alt,
  label,
  className,
}: {
  readonly src: string
  readonly alt: string
  readonly label: string
  readonly className?: string
}): React.JSX.Element {
  return (
    <Item
      variant="outline"
      size="xs"
      className={cn('w-fit', className)}
    >
      <ItemMedia>
        <Picture
          src={src}
          alt={alt}
          width={32}
          height={32}
          position="top"
          className="size-8 object-contain"
        />
      </ItemMedia>
      <ItemContent>
        <ItemDescription>{label}</ItemDescription>
      </ItemContent>
    </Item>
  )
}

type MenuViewProps = {
  readonly data: AdministratorMenuShowResponse
}

export function MenuView({ data }: MenuViewProps): React.JSX.Element {
  const typeLabel = optionLabel(MENU_ITEM_TYPE_OPTIONS, data.type)

  return (
    <section
      className="flex flex-col gap-6 p-4"
      data-testid="menu-detail-view"
    >
      <DescriptionCard
        icon={ListIcon}
        title={m.menus_menu_view_menu_information()}
        contentClassName="flex flex-col gap-4"
      >
        <DescriptionList className="sm:grid-cols-2">
          <DescriptionItem label={m.common_name()}>
            {data.name || '-'}
          </DescriptionItem>

          <DescriptionItem label={m.common_type()}>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{typeLabel}</Badge>
              {data.isInitial && (
                <Badge variant="info">
                  <HouseIcon data-icon="inline-start" />
                  {m.menus_menu_view_home_page()}
                </Badge>
              )}
            </div>
          </DescriptionItem>

          <DescriptionItem label={m.menus_menu_view_position()}>
            {(data.order ?? 0) + 1}
          </DescriptionItem>

          <DescriptionItem label={m.menus_menu_view_icon()}>
            {data.icon && (
              <MenuIconPreview
                src={data.icon}
                alt={m.menus_menu_view_menu_icon()}
                label={m.menus_menu_view_custom_icon()}
              />
            )}
            {!data.icon && m.menus_menu_view_default_type_icon()}
          </DescriptionItem>

          {data.type !== MENU_ITEM_TYPE.SEPARATOR && (
            <DescriptionItem label={m.menus_menu_view_parent_menu()}>
              {menuRefName(data.parent) || m.menus_menu_view_none_root()}
            </DescriptionItem>
          )}
        </DescriptionList>

        {data.type === MENU_ITEM_TYPE.SEPARATOR && (
          <Alert>
            <AlertDescription>
              {m.menus_menu_view_item_visual_separator_separators_used()}
            </AlertDescription>
          </Alert>
        )}
      </DescriptionCard>

      {data.type !== MENU_ITEM_TYPE.SEPARATOR && (
        <DescriptionCard
          icon={GearIcon}
          title={m.menus_menu_view_configuration()}
        >
          <DescriptionList>
            {(data.type === MENU_ITEM_TYPE.TABLE ||
              data.type === MENU_ITEM_TYPE.FORM) && (
              <DescriptionItem label={m.menus_menu_view_table()}>
                {menuRefName(data.table) || '-'}
              </DescriptionItem>
            )}

            {data.type === MENU_ITEM_TYPE.PAGE && (
              <DescriptionItem label={m.menus_menu_view_page_content()}>
                {data.html && <RichText content={data.html} />}
                {!data.html && '-'}
              </DescriptionItem>
            )}

            {data.type === MENU_ITEM_TYPE.EXTERNAL && (
              <DescriptionItem label="URL">
                {data.url && isSafeHref(data.url) && (
                  <a
                    href={data.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-link hover:underline"
                  >
                    {data.url}
                    <ArrowSquareOutIcon className="size-3.5" />
                  </a>
                )}
                {!data.url && '-'}
              </DescriptionItem>
            )}
          </DescriptionList>
        </DescriptionCard>
      )}
    </section>
  )
}
