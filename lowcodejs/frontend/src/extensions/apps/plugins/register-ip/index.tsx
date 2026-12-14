import { GlobeIcon } from '@phosphor-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import React from 'react'
import { toast } from 'sonner'

import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
import { Spinner } from '#/components/ui/spinner'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useRegisterIpMutation } from '#/integrations/tanstack-query/mutations/extensions/apps'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

type Props = {
  /** Table in focus. Received via the `<ExtensionSlot id="table.row.actions">` context. */
  table?: WorkspaceTableShowResponse
  /** Record of the row where the dropdown was opened. */
  row: WorkspaceRowShowResponse
  /** Slug of the current table. */
  slug: string
}

export default function RegisterIpPlugin({
  row,
  slug,
}: Props): React.JSX.Element {
  const queryClient = useQueryClient()
  const registerIp = useRegisterIpMutation()
  const pendingRef = React.useRef(false)

  async function handleRegister(): Promise<void> {
    // The item stays open after the click (`closeOnClick={false}`), so a
    // second click in the middle of the request registered the IP twice. A ref, not
    // `isPending`: that one only changes on the next render, and the double click comes before.
    if (pendingRef.current) return
    pendingRef.current = true
    try {
      // The real IP is resolved on the backend (from the request); the front only
      // triggers the action. The write goes straight to the row, in the hidden "ip" field.
      const data = await registerIp.mutateAsync({ slug, rowId: row._id })
      // The `ip` cell reads the row from the cache: without invalidating, it only changed on F5.
      await invalidateResources(queryClient, [['rows', slug]])
      toast.success(m.register_ip_ip_registered(), {
        description: m.register_ip_ip_saved_record({ ip: data.ip }),
      })
    } catch {
      toast.error(m.register_ip_could_not_register_ip(), {
        description: m.register_ip_make_sure_table_has_ip(),
      })
    } finally {
      pendingRef.current = false
    }
  }

  return (
    <DropdownMenuItem
      className="w-full cursor-pointer"
      closeOnClick={false}
      disabled={registerIp.isPending}
      onClick={() => void handleRegister()}
      data-testid="plugin-register-ip"
    >
      {registerIp.isPending && <Spinner data-icon="inline-start" />}
      {!registerIp.isPending && <GlobeIcon data-icon="inline-start" />}
      <span>{m.register_ip_register_ip()}</span>
    </DropdownMenuItem>
  )
}
