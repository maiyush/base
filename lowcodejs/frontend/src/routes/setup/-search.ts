import { text } from '#/lib/list-search'

export type SetupSearch = {
  blocked?: string
}

export const validateSetupSearch = (
  search: Partial<SetupSearch>,
): SetupSearch => ({
  blocked: text(search.blocked),
})
