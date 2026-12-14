import { useRouterState } from '@tanstack/react-router'
import React from 'react'

import { rawText } from '#/lib/list-search'
import { isRecord } from '#/lib/payload-guard'
import type { WorkspaceRowShowResponse } from '@lowcodejs/shared'

/**
 * `?rowId=...` deep link (member, mention and comment notifications): opens
 * the record once, as soon as it shows on the list (calendar and kanban).
 */
export function useDeepLinkRow(
  rows: Array<WorkspaceRowShowResponse>,
  open: (row: WorkspaceRowShowResponse) => void,
): void {
  const searchParams = useRouterState({ select: (s) => s.location.search })
  const openedRowIdRef = React.useRef<string | null>(null)
  const openRef = React.useRef(open)
  // The latest value, written after the render commits: the React Compiler
  // rejects a ref written during render (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
  React.useLayoutEffect(() => {
    openRef.current = open
  })

  React.useEffect(() => {
    let rowIdParam: string | undefined
    if (isRecord(searchParams)) rowIdParam = rawText(searchParams.rowId)
    if (!rowIdParam) return
    if (openedRowIdRef.current === rowIdParam) return
    const target = rows.find((row) => row._id === rowIdParam)
    if (!target) return
    openedRowIdRef.current = rowIdParam
    openRef.current(target)
  }, [searchParams, rows])
}
