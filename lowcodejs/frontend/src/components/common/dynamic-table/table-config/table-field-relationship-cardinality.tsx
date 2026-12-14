import { Badge } from '#/components/ui/badge'
import { Field, FieldTitle } from '#/components/ui/field'
import { m } from '#/paraglide/messages.js'

export function TableFieldRelationshipCardinality(props: {
  readonly sourceMultiple: boolean
  readonly mirrorMultiple: boolean
}): React.JSX.Element {
  let label = m.fields_relationship_cardinality_one_to_many()
  if (!props.sourceMultiple && !props.mirrorMultiple) {
    label = m.fields_relationship_cardinality_one_to_one()
  }
  if (props.sourceMultiple && props.mirrorMultiple) {
    label = m.fields_relationship_cardinality_many_to_many()
  }

  return (
    <Field
      data-slot="table-field-relationship-cardinality"
      data-testid="table-field-relationship-cardinality"
    >
      <FieldTitle>
        {m.kit_table_field_relationship_cardinality_cardinality()}
      </FieldTitle>
      <Badge variant="secondary">{label}</Badge>
    </Field>
  )
}
