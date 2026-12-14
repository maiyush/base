// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { FilterField } from '#/components/common/list-shell/list-shell-context'
import { FIELD_TYPE } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'

import { FilterFieldsForm } from './filter-fields'

function renderForm(field: FilterField): void {
  render(
    <FilterFieldsForm
      fields={[field]}
      filterValues={{}}
      setFilterValues={vi.fn()}
      removeFilter={vi.fn()}
      handleMultiValueChange={vi.fn()}
      search={{}}
    />,
  )
}

/** Auditoria 2026-10-26: "Vazio" nos filtros de sistema e sem nome acessivel. */
describe('FilterFieldsForm: opção Vazio', () => {
  it('filtro de campo da tabela tem "Vazio" com o nome do campo', () => {
    renderForm({
      slug: 'titulo',
      name: 'Título',
      type: FIELD_TYPE.TEXT_SHORT,
      multiple: false,
    })

    expect(
      screen.getByLabelText(m.kit_filter_fields_empty_in({ field: 'Título' })),
    ).toBeTruthy()
  })

  it('filtro de sistema (emptyFilter: false) não oferece "Vazio"', () => {
    renderForm({
      slug: 'nome',
      name: 'Nome',
      type: FIELD_TYPE.TEXT_SHORT,
      multiple: false,
      emptyFilter: false,
    })

    expect(screen.queryByTestId('filter-empty-nome')).toBeNull()
  })
})
