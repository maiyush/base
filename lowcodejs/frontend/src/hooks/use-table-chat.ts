import { getRouteApi } from '@tanstack/react-router'

import { useChatSidebar } from '#/hooks/use-persisted-toggle'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import { AREA_CAPABILITY } from '#/lib/entity'

const rootApi = getRouteApi('__root__')

/**
 * Whether the assistant shows on the table screens (list and rows), and the
 * state of its side panel.
 *
 * Chat needs the global toggle AND the MANAGE_CHAT capability. The bypass is
 * MASTER's, not any privileged role's: that is what `chat-socket.service.ts`
 * does on the other side. With `privileged` the button showed for an
 * ADMINISTRATOR without MANAGE_CHAT, the socket connected and dropped with
 * "you do not have permission".
 */
export function useTableChat(): {
  enabled: boolean
  open: boolean
  onOpenChange: (value: boolean) => void
} {
  const { aiAssistantEnabled } = rootApi.useLoaderData()
  const { can } = usePlaneAccess()
  const { open, onOpenChange } = useChatSidebar()

  return {
    enabled: aiAssistantEnabled && can(AREA_CAPABILITY.MANAGE_CHAT),
    open,
    onOpenChange,
  }
}
