import { describe, expect, it } from 'vitest'

import { FIELD_TYPE } from '#/lib/entity'
import { makeField, makeGroupConfiguration } from '#/lib/test-factories'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceTableGroupResponse,
} from '@lowcodejs/shared'

import { collectColumnCandidates } from './field-columns'

/**
 * The field visibility binding is a permission, not a layout preference.
 * A loose field on the table always went through it; a group child marked with
 * `showInParentList` went up to the listing without going through it, so the field hidden
 * from the actor came back as a column -- with the value inside.
 */

// The case only reads slug, trashed and the two group child promotion marks; the
// rest of the field comes neutral from the factory.
function fieldValue(
  over: Partial<WorkspaceFieldShowResponse>,
): WorkspaceFieldShowResponse {
  return makeField({ _id: '1', slug: 'campo', name: 'Campo', ...over })
}

function group(
  fields: Array<WorkspaceFieldShowResponse>,
): WorkspaceTableGroupResponse {
  return makeGroupConfiguration({ _id: 'g1', name: 'Grupo', fields })
}

const visivel = (): boolean => true
const escondeSecreto = (field: WorkspaceFieldShowResponse): boolean =>
  field.slug !== 'secreto'

describe('collectColumnCandidates', () => {
  it('takes the table field the actor sees', () => {
    const candidatos = collectColumnCandidates(
      [fieldValue({ _id: '1', slug: 'nome' })],
      undefined,
      visivel,
    )
    expect(candidatos.map((c) => c.field.slug)).toEqual(['nome'])
  })

  it('does not take an HTML_CONTENT field to the list', () => {
    const candidatos = collectColumnCandidates(
      [
        fieldValue({ _id: '1', slug: 'nome' }),
        fieldValue({ _id: '2', slug: 'aviso', type: FIELD_TYPE.HTML_CONTENT }),
      ],
      undefined,
      visivel,
    )
    expect(candidatos.map((c) => c.field.slug)).toEqual(['nome'])
  })

  it('does not take the table field hidden from the actor', () => {
    const candidatos = collectColumnCandidates(
      [fieldValue({ _id: '1', slug: 'secreto' })],
      undefined,
      escondeSecreto,
    )
    expect(candidatos).toHaveLength(0)
  })

  it('takes the group child marked to go up to the listing', () => {
    const filho = fieldValue({
      _id: '2',
      slug: 'visivel',
      showInParentList: true,
      visibleInParentList: true,
    })
    const candidatos = collectColumnCandidates([], [group([filho])], visivel)
    expect(candidatos.map((c) => c.field.slug)).toEqual(['visivel'])
  })

  it('does not take the group child hidden from the actor, even if marked', () => {
    const filho = fieldValue({
      _id: '2',
      slug: 'secreto',
      showInParentList: true,
      visibleInParentList: true,
    })
    const candidatos = collectColumnCandidates(
      [],
      [group([filho])],
      escondeSecreto,
    )
    expect(candidatos).toHaveLength(0)
  })

  it('hiding the child does not drop the visible siblings of the same group', () => {
    const mixedGroup = group([
      fieldValue({
        _id: '2',
        slug: 'secreto',
        showInParentList: true,
        visibleInParentList: true,
      }),
      fieldValue({
        _id: '3',
        slug: 'publico',
        showInParentList: true,
        visibleInParentList: true,
      }),
    ])
    const candidatos = collectColumnCandidates([], [mixedGroup], escondeSecreto)
    expect(candidatos.map((c) => c.field.slug)).toEqual(['publico'])
  })
})
