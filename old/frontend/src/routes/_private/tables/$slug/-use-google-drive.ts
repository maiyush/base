import { useQuery } from '@tanstack/react-query'
import React from 'react'
import { toast } from 'sonner'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import {
  useTableRowGoogleDriveDocumentCreateMutation,
  useTableRowGoogleDriveInsertMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { settingQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { GOOGLE_DRIVE_MAX_FILES } from '#/lib/entity'
import type { GOOGLE_DOCUMENT_KIND } from '#/lib/entity'
import {
  GoogleDriveBrowser,
  GoogleDriveError,
  GoogleDriveTable,
} from '#/lib/google-drive'
import type { GoogleDriveConfig } from '#/lib/google-drive'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'
import { getLocale } from '#/paraglide/runtime.js'
import type { ValueOf, WorkspaceTableShowResponse } from '@lowcodejs/shared'

/** The token of the user and the Drive files he picked. */
export type GoogleDrivePicked = {
  readonly token: string
  readonly fileIds: ReadonlyArray<string>
}

export type GoogleDriveFlow = {
  /** The integration is on and the three keys are filled in the settings. */
  readonly enabled: boolean
  readonly config: GoogleDriveConfig | null
  /** The table maps at least the title: without it there is no row to build. */
  readonly mapped: boolean
  /** Token, Picker or request in flight. */
  readonly busy: boolean
  /** Authorizes, opens the Picker and inserts what was picked. */
  readonly pickAndInsert: () => Promise<void>
  /** Authorizes and opens the Picker; `null` when the user closes either one. */
  readonly pick: () => Promise<GoogleDrivePicked | null>
  /** Creates a Docs/Sheets/Slides in the Drive and the row that links it. */
  readonly createDocument: (
    kind: ValueOf<typeof GOOGLE_DOCUMENT_KIND>,
    title: string,
  ) => Promise<boolean>
}

/** The success notice names what was created: "Documento" read wrong for a sheet or a deck. */
const CREATED_MESSAGE = {
  document: m.tables_google_drive_document_created,
  spreadsheet: m.tables_google_drive_spreadsheet_created,
  presentation: m.tables_google_drive_presentation_created,
} satisfies Record<ValueOf<typeof GOOGLE_DOCUMENT_KIND>, () => string>

/**
 * The Google Drive actions of one table: the browser half (token and Picker, `lib/google-drive.ts`)
 * and the API half (the insert mutations). The token is a local of each call, never state:
 * it lives one hour and nothing here keeps it.
 */
export function useGoogleDrive(
  slug: string,
  table: WorkspaceTableShowResponse | undefined,
): GoogleDriveFlow {
  const setting = useQuery(settingQueryOptions())
  const config = GoogleDriveBrowser.configOf(setting.data)
  const mapped = GoogleDriveTable.isMapped(table)
  const [authorizing, setAuthorizing] = React.useState(false)

  const insert = useTableRowGoogleDriveInsertMutation({
    async onSuccess(result, _variables, _onMutateResult, { client }) {
      await client.invalidateQueries({ queryKey: queryKeys.rows.all(slug) })
      if (result.failed.length === 0) {
        toast.success(
          m.tables_google_drive_inserted({ count: result.created.length }),
        )
        return
      }
      toast.warning(
        m.tables_google_drive_inserted_partial({
          created: result.created.length,
          failed: result.failed.length,
        }),
      )
    },
    onError(error): void {
      handleApiError(error, { context: m.tables_google_drive_insert_error() })
    },
  })

  const create = useTableRowGoogleDriveDocumentCreateMutation({
    async onSuccess(_row, variables, _onMutateResult, { client }) {
      await client.invalidateQueries({ queryKey: queryKeys.rows.all(slug) })
      toast.success(CREATED_MESSAGE[variables.kind]())
    },
    onError(error): void {
      handleApiError(error, { context: m.tables_google_drive_insert_error() })
    },
  })

  function reportBrowserFailure(error: unknown): void {
    if (error instanceof GoogleDriveError && error.reason === 'denied') {
      toast.error(m.tables_google_drive_denied())
      return
    }
    toast.error(m.tables_google_drive_unavailable())
  }

  async function pick(): Promise<GoogleDrivePicked | null> {
    if (!config) return null

    setAuthorizing(true)
    try {
      const token = await GoogleDriveBrowser.requestToken(config)
      const fileIds = await GoogleDriveBrowser.pickFiles(
        config,
        token,
        getLocale(),
      )
      if (!fileIds || fileIds.length === 0) return null
      if (fileIds.length > GOOGLE_DRIVE_MAX_FILES) {
        toast.error(
          m.tables_google_drive_too_many({ max: GOOGLE_DRIVE_MAX_FILES }),
        )
        return null
      }
      return { token, fileIds }
    } catch (error) {
      reportBrowserFailure(error)
      return null
    } finally {
      setAuthorizing(false)
    }
  }

  async function pickAndInsert(): Promise<void> {
    const picked = await pick()
    if (!picked) return
    // The API copies each thumbnail and writes row by row: without this the screen sat still
    // between the Picker closing and the result toast. The result toast is the mutation's own.
    const progress = toast.loading(
      m.tables_google_drive_inserting({ count: picked.fileIds.length }),
    )
    insert.mutate(
      {
        slug,
        accessToken: picked.token,
        fileIds: [...picked.fileIds],
      },
      { onSettled: () => toast.dismiss(progress) },
    )
  }

  async function createDocument(
    kind: ValueOf<typeof GOOGLE_DOCUMENT_KIND>,
    title: string,
  ): Promise<boolean> {
    if (!config) return false

    setAuthorizing(true)
    try {
      const token = await GoogleDriveBrowser.requestToken(config)
      await create.mutateAsync({ slug, accessToken: token, title, kind })
      return true
    } catch (error) {
      // The mutation already reported its own failure in `onError`.
      if (error instanceof GoogleDriveError) reportBrowserFailure(error)
      return false
    } finally {
      setAuthorizing(false)
    }
  }

  return {
    enabled: config !== null,
    config,
    mapped,
    busy: authorizing || insert.isPending || create.isPending,
    pickAndInsert,
    pick,
    createDocument,
  }
}
