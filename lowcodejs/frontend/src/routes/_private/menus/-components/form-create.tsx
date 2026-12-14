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
import { useMenuCreateMutation } from '#/integrations/tanstack-query/mutations/menu'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'

import {
  MENUS_BACK,
  MENU_FORM_FIELDS,
  MenuFields,
  MenuFormValidator,
  menuFormDefaultValues,
  menuFormToPayload,
} from './form-fields'

export function MenuFormCreate(): React.JSX.Element {
  const { form, formId, isPending, onSubmit } = useResourceForm({
    formId: 'create-menu-form',
    validator: MenuFormValidator,
    defaults: menuFormDefaultValues,
    fields: MENU_FORM_FIELDS,
    mutation: useMenuCreateMutation,
    invalidate: [queryKeys.menus.all],
    backTo: MENUS_BACK,
    success: {
      title: m.menus_form_create_success_title(),
      description: m.menus_form_create_success_description(),
    },
    error: m.menus_form_create_error(),
    payload: (values, menuForm) => menuFormToPayload(menuForm, values),
  })

  return (
    <FormShell
      data-testid="create-menu-page"
      formId={formId}
      back={MENUS_BACK}
      isPending={isPending}
    >
      <FormShellHeader>
        <FormShellTitle>{m.menus_form_create_create_new_menu()}</FormShellTitle>
      </FormShellHeader>

      <FormShellContent
        data-testid="create-menu-form"
        onSubmit={detached(onSubmit)}
      >
        <MenuFields
          form={form}
          isPending={isPending}
        />
      </FormShellContent>

      <FormShellFooter>
        <FormShellDiscard />
        <FormShellSubmit>{m.common_create()}</FormShellSubmit>
      </FormShellFooter>
      <FormShellLeaveGuard form={form} />
    </FormShell>
  )
}
