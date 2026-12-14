import { SidebarIcon } from '@phosphor-icons/react'
import React, { useState } from 'react'
import { usePanelRef } from 'react-resizable-panels'

import { Button } from '#/components/ui/button'
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '#/components/ui/resizable'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { useIsMobile } from '#/hooks/use-mobile'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import type { CatNode } from '#/lib/document-helpers'
import {
  buildCategoryOrderMap,
  buildDepthMap,
  buildDescendantsMap,
  buildDocBlocks,
  buildLabelMap,
  firstCategoryField,
  getRowLeafId,
  headerSorter,
  rowHeadingLevelFromLeaf,
  rowIndentPxFromLeaf,
  rowLeafLabel,
  rowMatchesCategory,
} from '#/lib/document-helpers'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import type { TableViewProps } from './view-props'
import { DocumentMain } from '../document/document-main'
import { DocumentPrintButton } from '../document/document-print-button'
import { DocumentSidebar } from '../document/document-sidebar'
import { DocumentToc } from '../document/document-toc'

const DEFAULT_SIDEBAR_WIDTH = 288 // w-72
const MIN_SIDEBAR_WIDTH = 180
const MAX_SIDEBAR_WIDTH = 600
const COLLAPSED_SIDEBAR_WIDTH = 40

export function TableDocumentView({
  data,
  headers,
  order,
  table,
}: Pick<
  TableViewProps,
  'data' | 'headers' | 'order' | 'table'
>): React.ReactElement {
  const categoryField = firstCategoryField(headers, order, table.layoutFields)
  const isMobile = useIsMobile()
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    null,
  )
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const sidebarPanelRef = usePanelRef()

  function toggleSidebar(): void {
    const panel = sidebarPanelRef.current
    if (!panel) return
    if (panel.isCollapsed()) panel.expand()
    else panel.collapse()
  }

  const orderedHeaders = headers
    .filter((h) => !h.trashed)
    .sort(headerSorter(order))

  const docBlocks = buildDocBlocks(orderedHeaders, table.layoutFields)

  function computeCategoryTree(): Array<CatNode> {
    if (!categoryField) return []
    return categoryField.category
  }
  const categoryTree: Array<CatNode> = computeCategoryTree()

  const depthMap = buildDepthMap(categoryTree)
  const labelMap = buildLabelMap(categoryTree)

  const descendantsMap = buildDescendantsMap(categoryTree)

  function computeFilteredRows(): Array<WorkspaceRowShowResponse> {
    if (!categoryField) return data

    return data.filter((row) =>
      rowMatchesCategory(
        row,
        categoryField.slug,
        selectedCategoryId,
        descendantsMap,
      ),
    )
  }
  const filteredRows = computeFilteredRows()

  let filterLabel: string | null = null
  if (selectedCategoryId) {
    filterLabel = labelMap.get(selectedCategoryId) ?? selectedCategoryId
  }

  const getIndentPx = (row: WorkspaceRowShowResponse): number => {
    if (categoryField) {
      return rowIndentPxFromLeaf(row, categoryField.slug, depthMap)
    }
    return 0
  }

  const getLeafLabel = (row: WorkspaceRowShowResponse): string | null => {
    if (categoryField) return rowLeafLabel(row, categoryField.slug, labelMap)
    return null
  }

  const categoryOrderMap = buildCategoryOrderMap(categoryTree)

  function computeSortedRows(): Array<WorkspaceRowShowResponse> {
    if (!categoryField) return filteredRows

    const slug = categoryField.slug
    // Without a leaf (or a leaf outside the tree), the record goes to the end.
    const orderOf = (row: WorkspaceRowShowResponse): number => {
      const leaf = getRowLeafId(row, slug)
      if (!leaf) return Number.POSITIVE_INFINITY
      return categoryOrderMap.get(leaf) ?? Number.POSITIVE_INFINITY
    }

    return [...filteredRows].sort((a, b) => {
      const ordA = orderOf(a)
      const ordB = orderOf(b)
      if (ordA !== ordB) return ordA - ordB

      return String(a._id).localeCompare(String(b._id))
    })
  }
  const sortedRows = computeSortedRows()

  const getHeadingLevel = (row: WorkspaceRowShowResponse): number => {
    if (categoryField) {
      return rowHeadingLevelFromLeaf(row, categoryField.slug, depthMap)
    }
    return 2
  }

  function handlePrint(): void {
    // Native printing of what is already rendered on screen: the browser uses the
    // real DOM + CSS (`prose` classes), so it comes out faithful and instant, and the
    // user can save as PDF from the print window itself. The
    // `@media print` CSS (styles.css) isolates the document content from the rest of the
    // interface. We force the light theme while printing so it does not come out dark.
    const root = document.documentElement
    const wasDark = root.classList.contains('dark')

    function restore(): void {
      if (wasDark) root.classList.add('dark')
      window.removeEventListener('afterprint', restore)
    }

    if (wasDark) root.classList.remove('dark')
    window.addEventListener('afterprint', restore)
    window.print()
  }

  const content = (
    <div className="document-print-content h-full min-w-0 flex-1 overflow-y-auto">
      {/* Table title: visible only when printing, at the top of the PDF. */}
      <h1 className="print-only mb-4 px-4 pt-4 text-2xl font-bold">
        {table.name}
      </h1>
      {isMobile && (
        <div className="no-print sticky top-0 z-sticky flex items-center gap-2 border-b bg-background py-2 pr-12 pl-3">
          <Sheet>
            <SheetTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-2"
                />
              }
            >
              <SidebarIcon data-icon="inline-start" />
              {m.views_table_document_view_index()}
            </SheetTrigger>
            <SheetContent
              side="left"
              className="p-0 sm:max-w-sm"
            >
              <SheetHeader className="sr-only">
                <SheetTitle>
                  {categoryField?.name ?? m.views_table_document_view_index()}
                </SheetTitle>
                <SheetDescription>
                  {m.views_table_document_view_browse_sections_document()}
                </SheetDescription>
              </SheetHeader>
              {categoryField && (
                <DocumentMobileSidebar
                  title={categoryField.name}
                  nodes={categoryTree}
                  selectedId={selectedCategoryId}
                  onSelect={setSelectedCategoryId}
                  categoryField={categoryField}
                />
              )}
            </SheetContent>
          </Sheet>
        </div>
      )}
      <DocumentToc
        nodes={categoryTree}
        title={
          categoryField?.name ?? m.views_table_document_view_table_contents()
        }
      />
      <DocumentMain
        rows={sortedRows}
        total={data.length}
        filterLabel={filterLabel}
        blocks={docBlocks}
        getIndentPx={getIndentPx}
        getLeafLabel={getLeafLabel}
        getHeadingLevel={getHeadingLevel}
        categorySlug={categoryField?.slug ?? 'category'}
        selectedCategoryId={selectedCategoryId}
      />
    </div>
  )

  return (
    <div
      className="document-print-root relative flex min-h-0 w-full flex-1 overflow-hidden"
      data-testid="table-document-view"
    >
      <DocumentPrintButton onClick={handlePrint} />

      {isMobile && content}

      {/* Sidebar inline (desktop), redimensionavel e recolhivel. */}
      {!isMobile && (
        <ResizablePanelGroup
          orientation="horizontal"
          className="document-print-root"
        >
          <ResizablePanel
            panelRef={sidebarPanelRef}
            className="no-print"
            defaultSize={DEFAULT_SIDEBAR_WIDTH}
            minSize={MIN_SIDEBAR_WIDTH}
            maxSize={MAX_SIDEBAR_WIDTH}
            collapsible
            collapsedSize={COLLAPSED_SIDEBAR_WIDTH}
            groupResizeBehavior="preserve-pixel-size"
            onResize={() =>
              setIsSidebarOpen(!sidebarPanelRef.current?.isCollapsed())
            }
          >
            {/* The view only runs with a category field; without it there is no index. */}
            {categoryField && (
              <DocumentSidebar
                title={categoryField.name}
                nodes={categoryTree}
                selectedId={selectedCategoryId}
                onSelect={setSelectedCategoryId}
                isOpen={isSidebarOpen}
                onToggle={toggleSidebar}
                categoryField={categoryField}
              />
            )}
          </ResizablePanel>
          {isSidebarOpen && (
            <ResizableHandle
              withHandle
              aria-label={m.views_table_document_view_resize_side_panel()}
              className="no-print"
            />
          )}
          <ResizablePanel className="document-print-content">
            {content}
          </ResizablePanel>
        </ResizablePanelGroup>
      )}
    </div>
  )
}

/**
 * Document index inside the mobile Sheet.
 *
 * Mounted only when the Sheet opens, so the state initializes itself and goes away on
 * close (sheet-pattern, rule 16). Closing is the `closeRef` anchored on the
 * visible footer button, through `useDismissableDialog`; no `open`/`onOpenChange` and
 * no hidden `SheetClose` just to hold the ref.
 */
function DocumentMobileSidebar({
  title,
  nodes,
  selectedId,
  onSelect,
  categoryField,
}: {
  readonly title: string
  readonly nodes: Array<CatNode>
  readonly selectedId: string | null
  readonly onSelect: (id: string | null) => void
  readonly categoryField: WorkspaceFieldShowResponse
}): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()

  return (
    <React.Fragment>
      <DocumentSidebar
        title={title}
        nodes={nodes}
        selectedId={selectedId}
        onSelect={(id) => {
          onSelect(id)
          close()
        }}
        isOpen
        onToggle={close}
        categoryField={categoryField}
      />
      <SheetFooter>
        <SheetClose
          render={
            <Button
              ref={closeRef}
              type="button"
              variant="outline"
            />
          }
        >
          {m.common_close()}
        </SheetClose>
      </SheetFooter>
    </React.Fragment>
  )
}
