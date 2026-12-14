/**
 * The user picker item, shared by `lookup` (the page) and `lookup-show`
 * (a single one): the minimum to choose someone, the name. No e-mail, group or
 * status.
 */
export type UserLookupItem = { _id: string; name: string }
