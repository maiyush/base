// The Either lives in `@lowcodejs/shared`; this path only re-exports it for the
// imports still left in `app/domain/`, `app/extensions/` and `app/repositories/`,
// which other work streams own. New code imports `@lowcodejs/shared`; once
// those three move, this file goes (TASKS 6.2).
export { Left, Right, left, right, type Either } from '@lowcodejs/shared'
