import { SignOutIcon } from '@phosphor-icons/react'
import { useRouter, useSearch } from '@tanstack/react-router'
import React from 'react'

import { Button } from '#/components/ui/button'
import { m } from '#/paraglide/messages.js'

export function TrashButton(): React.JSX.Element {
  const search = useSearch({
    strict: false,
  })

  const router = useRouter()

  return (
    <Button
      data-slot="trash-button"
      data-testid="trash-toggle-btn"
      onClick={() => {
        if (!search.trashed) {
          void router.navigate({
            to: '.',
            // Boolean, not `'true'`: a boolean-looking string is serialized by the router
            // as JSON (`trashed=%22true%22`). And the screen's `perPage` stays:
            // hardcoding 50 overrode the installation's.
            search: (state) => ({
              ...state,
              trashed: true,
              page: 1,
            }),
          })
          return
        }

        void router.navigate({
          to: '.',
          search: (state) => {
            const { trashed, ...rest } = state
            return { ...rest, page: 1 }
          },
        })
      }}
      // State in `data-active` and the border highlight comes from it, with no
      // conditional class. Not `aria-pressed`: the label already changes ("Ver"/"Sair da
      // lixeira"), and a toggle with a changing label reads the state twice.
      data-active={search.trashed === true || undefined}
      className="data-active:border-muted-foreground"
      variant="outline"
      size="sm"
    >
      {!search.trashed && (
        <React.Fragment>
          <SignOutIcon data-icon="inline-start" />
          <span>{m.kit_trash_button_view_trash()}</span>
        </React.Fragment>
      )}
      {search.trashed && (
        <React.Fragment>
          <SignOutIcon
            data-icon="inline-start"
            className="rotate-180"
          />
          <span>{m.kit_trash_button_leave_trash()}</span>
        </React.Fragment>
      )}
    </Button>
  )
}
