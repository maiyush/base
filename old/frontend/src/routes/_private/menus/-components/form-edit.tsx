import { useSuspenseQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type React from 'react'

import {
  FormShell,
  FormShellContent,
  FormShellDiscard,
  FormShellFooter,
  FormShellHeader,
  FormShellLeaveGuard,
  FormShellSubmit,
  FormShellTitle,
} from '#/components/common/form-shell'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useResourceForm } from '#/hooks/use-resource-form'
import { useMenuUpdateMutation } from '#/integrations/tanstack-query/mutations/menu'
import { menuQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'

import {
  MENUS_BACK,
  MENU_FORM_FIELDS,
  MenuFields,
  MenuFormValidator,
  menuFormToPayload,
  menuToFormValues,
} from './form-fields'

const route = getRouteApi('/_private/menus/$menuId/edit')

export function MenuFormEdit(): React.JSX.Element {
  const { menuId } = route.useParams()
  const { data: menu } = useSuspenseQuery(menuQueryOptions(menuId))

  // Saving or discarding goes back to the detail, without stacking the edit.
  const detail = { to: '/menus/$menuId', params: { menuId } } as const

  const { form, formId, isPending, onSubmit, discard } = useResourceForm({
    formId: 'menu-update-form',
    validator: MenuFormValidator,
    defaults: menuToFormValues(menu),
    fields: MENU_FORM_FIELDS,
    mutation: useMenuUpdateMutation,
    invalidate: [queryKeys.menus.all],
    success: {
      title: m.menus_form_edit_success_title(),
      description: m.menus_form_edit_success_description(),
    },
    error: m.menus_form_edit_error(),
    backTo: detail,
    payload: (values, menuForm) => {
      const payload = menuFormToPayload(menuForm, values)
      if (!payload) return null
      return { _id: menu._id, ...payload }
    },
  })

  return (
    <FormShell
      data-testid="menu-detail-page"
      formId={formId}
      back={MENUS_BACK}
      isPending={isPending}
      onDiscard={discard}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>{m.menus_form_edit_edit_menu()}</FormShellTitle>
      </FormShellHeader>

      <FormShellContent
        data-testid="menu-update-form"
        onSubmit={detached(onSubmit)}
      >
        <MenuFields
          form={form}
          isPending={isPending}
          originalType={menu.type}
          hasChildren={(menu.children?.length ?? 0) > 0}
          menuId={menu._id}
        />
      </FormShellContent>

      <FormShellFooter>
        <FormShellDiscard data-testid="menu-update-cancel-btn" />
        <FormShellSubmit data-testid="menu-update-submit-btn" />
      </FormShellFooter>
      <FormShellLeaveGuard form={form} />
    </FormShell>
  )
}
