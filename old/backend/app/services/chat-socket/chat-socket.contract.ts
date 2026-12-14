import type { Server as HttpServer } from 'node:http'

import type { Server as SocketIOServer } from 'socket.io'

import { z } from '#core/validator'
import type { JwtDecoder } from '#services/socket-auth/socket-auth.contract'

/**
 * The client `message` packet (`backend-fastify.md` §9): text and, optionally,
 * the attachment in `FileData` shape. Outside that the turn does not run.
 */
export const ChatSocketMessageValidator = z.object({
  message: z.string().trim().optional(),
  file: z
    .object({
      type: z.enum(['image', 'pdf'] as const),
      filename: z.string(),
      content_type: z.string().optional(),
      data_uri: z.string().optional(),
      extracted_text: z.string().optional(),
      page_count: z.number().optional(),
    })
    .nullable()
    .optional(),
})

/**
 * A message of the `history` packet. The `system` is ours and is rewritten on every
 * turn: the client only sends `user` and `assistant`.
 */
export const ChatSocketHistoryItemValidator = z.object({
  role: z.enum(['user', 'assistant'] as const),
  content: z.string(),
})

/**
 * Root Socket.IO server, the AI assistant. Besides authentication, it requires the
 * `MANAGE_CHAT` capability through the group closure (MASTER bypasses) and that the
 * assistant is enabled and configured in the Setting.
 *
 * It is the server, not a namespace: the other namespaces are created from the
 * `SocketIOServer` this method returns.
 */
export abstract class ChatSocketContract {
  abstract init(httpServer: HttpServer, decode: JwtDecoder): SocketIOServer
}
