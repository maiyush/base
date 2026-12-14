import { MagnifyingGlassIcon, QuestionIcon, XIcon } from '@phosphor-icons/react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import React from 'react'

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#/components/ui/input-group'
import { Kbd } from '#/components/ui/kbd'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { text } from '#/lib/list-search'
import { m } from '#/paraglide/messages.js'

export function InputSearch(): React.JSX.Element {
  const searchTerm = useSearch({
    strict: false,
    select: (state) => text(state.search) ?? '',
  })
  const navigate = useNavigate()

  const [inputValue, setInputValue] = React.useState(searchTerm)

  // Puts the box back in sync with the URL when the `search` param changes from outside (e.g.
  // "Limpar filtros" removes the param and the box resets). During render, not in an effect:
  // the effect painted a frame with the old text.
  const [seenSearchTerm, setSeenSearchTerm] = React.useState(searchTerm)
  if (seenSearchTerm !== searchTerm) {
    setSeenSearchTerm(searchTerm)
    setInputValue(searchTerm)
  }

  // `undefined` removes the param from the URL; every search goes back to page 1.
  const applySearch = (search: string | undefined): void => {
    void navigate({
      to: '.',
      search: (state) => ({ ...state, search, page: 1 }),
    })
  }

  const handleChange = (value: string): void => {
    setInputValue(value)
    if (value.trim().length === 0 && searchTerm) applySearch(undefined)
  }

  const hasSearchValue = inputValue.length > 0

  const performSearch = (): void => {
    if (inputValue.trim().length > 0) applySearch(inputValue.trim())
  }

  const clearSearch = (): void => {
    setInputValue('')
    applySearch(undefined)
  }

  return (
    <div
      data-slot="input-search"
      className="flex-1 w-full"
    >
      <InputGroup>
        <InputGroupInput
          data-testid="search-input"
          value={inputValue}
          onChange={(e) => handleChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              performSearch()
            }
          }}
          // "Filtrar", not "Buscar": the header also has the global search
          // (Ctrl K), and two "Buscar" side by side did not say which is which.
          placeholder={m.layout_input_search_filter_placeholder()}
          aria-label={m.layout_input_search_filter_label()}
        />

        <InputGroupAddon>
          <Tooltip>
            <TooltipTrigger
              render={
                <InputGroupButton
                  variant="ghost"
                  aria-label={m.layout_input_search_help()}
                  size="icon-xs"
                />
              }
            >
              <QuestionIcon />
            </TooltipTrigger>
            <TooltipContent>
              <p>
                {m.layout_input_search_type_press()} <Kbd>Enter</Kbd>{' '}
                {m.layout_input_search_click_magnifier_search()}
              </p>
            </TooltipContent>
          </Tooltip>
        </InputGroupAddon>

        <InputGroupAddon align="inline-end">
          {hasSearchValue && (
            <InputGroupButton
              data-testid="search-clear-btn"
              onClick={clearSearch}
              variant="ghost"
              size="icon-xs"
              aria-label={m.layout_input_search_clear_search()}
            >
              <XIcon />
            </InputGroupButton>
          )}

          {!hasSearchValue && (
            <InputGroupButton
              data-testid="search-submit-btn"
              onClick={performSearch}
              variant="ghost"
              size="icon-xs"
              aria-label={m.layout_input_search_search()}
            >
              <MagnifyingGlassIcon />
            </InputGroupButton>
          )}
        </InputGroupAddon>
      </InputGroup>
    </div>
  )
}
