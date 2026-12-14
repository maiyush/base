import type {
  AdministratorUserShowResponse,
  WorkspaceFileShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

export type ForumMessage = {
  readonly id: string
  readonly text: string
  readonly author: AdministratorUserShowResponse | string | null
  readonly authorId: string | null
  readonly dateLabel: string
  readonly dateValue: string | null
  readonly attachments: Array<WorkspaceFileShowResponse>
  readonly mentions: Array<AdministratorUserShowResponse | string>
  readonly replyTo: string | null
  readonly reactions: Array<{
    readonly emoji: string
    readonly users: Array<string>
  }>
  readonly raw: WorkspaceRowShowResponse
}

export type ForumDocument = {
  readonly messageId: string
  readonly file: WorkspaceFileShowResponse
  readonly author: AdministratorUserShowResponse | string | null
  readonly dateLabel: string
}

/** Where the composer sits: below the conversation or in a side column. */
export type ForumComposerLayout = 'side' | 'bottom'
