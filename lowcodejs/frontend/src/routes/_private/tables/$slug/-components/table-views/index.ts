// Only the skeletons. The views come in through `React.lazy` in `table-view.tsx`, each
// in its own chunk; re-exporting them here made whoever imported a skeleton
// (the route itself, through `TableSkeleton`) pull all nine statically and
// broke the lazy loading. Whoever needs a view imports its file.
export { TableListViewSkeleton } from './table-list-view-skeleton'
export { TableKanbanViewSkeleton } from './table-kanban-view-skeleton'
export { TableForumViewSkeleton } from './table-forum-view-skeleton'
export { TableCalendarViewSkeleton } from './table-calendar-view-skeleton'
export { TableGanttViewSkeleton } from './table-gantt-view-skeleton'
export { TableDocumentViewSkeleton } from './table-document-view-skeleton'
export { TableGridViewSkeleton } from './table-grid-view-skeleton'
export { TableCardViewSkeleton } from './table-card-view-skeleton'
export { TableMosaicViewSkeleton } from './table-mosaic-view-skeleton'
export { TableSkeleton } from './table-skeleton'
