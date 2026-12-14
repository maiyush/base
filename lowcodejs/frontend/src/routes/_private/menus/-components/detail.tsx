import { useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type React from 'react'

import {
  FormShell,
  FormShellHeader,
  FormShellTitle,
} from '#/components/common/form-shell'
import { PageShellContent } from '#/components/common/page-shell'
import { menuQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import { m } from '#/paraglide/messages.js'

import { MENUS_BACK } from './form-fields'
import { MenuDetailActions } from './menu-detail-actions'
import { MenuView } from './menu-view'

const route = getRouteApi('/_private/menus/$menuId/')

export function MenuDetail(): React.JSX.Element {
  const { menuId } = route.useParams()

  const { data } = useSuspenseQuery(menuQueryOptions(menuId))

  // In read mode, discarding is leaving the screen — the FormShell default.
  return (
    <FormShell
      data-testid="menu-detail-page"
      formId="menu-detail"
      back={MENUS_BACK}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>{m.menus_detail_menu_details()}</FormShellTitle>

        {/* The actions live in the header, as on the user and group detail. */}
        <MenuDetailActions menu={data} />
      </FormShellHeader>

      <PageShellContent>
        <MenuView data={data} />
      </PageShellContent>
    </FormShell>
  )
}
