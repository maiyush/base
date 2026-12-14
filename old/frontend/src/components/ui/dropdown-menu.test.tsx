// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
} from './dropdown-menu'

describe('DropdownMenuLabel', () => {
  it('names the group when it sits inside DropdownMenuGroup', () => {
    render(
      <DropdownMenu open>
        <DropdownMenuContent>
          <DropdownMenuGroup>
            <DropdownMenuLabel>Ações</DropdownMenuLabel>
            <DropdownMenuItem>Editar</DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>,
    )

    expect(screen.getByRole('group', { name: 'Ações' })).toBeTruthy()
  })

  it('falls back to a div outside a group and keeps the menu up', () => {
    render(
      <DropdownMenu open>
        <DropdownMenuContent>
          <DropdownMenuLabel>Solto</DropdownMenuLabel>
          <DropdownMenuItem>Editar</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    )

    expect(screen.getByText('Solto').tagName).toBe('DIV')
    expect(screen.getByRole('menuitem', { name: 'Editar' })).toBeTruthy()
  })
})
