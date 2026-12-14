import {
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { RichText } from '#/components/common/rich-text'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { getDropdownContrastStyle } from '#/lib/chip-color'
import { FIELD_TYPE } from '#/lib/entity'
import {
  DATE_FORMAT_OPTIONS,
  FIELD_TYPE_OPTIONS,
  TEXT_FORMAT_OPTIONS,
  TEXT_LONG_FORMAT_OPTIONS,
  optionLabel,
} from '#/lib/labels'
import { isFieldShownInContext } from '#/lib/permission'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

// A format with its own label; the other types show the raw value.
const FORMAT_OPTIONS_BY_TYPE: Partial<
  Record<
    WorkspaceFieldShowResponse['type'],
    ReadonlyArray<{ value: string; label: string }>
  >
> = {
  [FIELD_TYPE.TEXT_SHORT]: TEXT_FORMAT_OPTIONS,
  [FIELD_TYPE.TEXT_LONG]: TEXT_LONG_FORMAT_OPTIONS,
  [FIELD_TYPE.DATE]: DATE_FORMAT_OPTIONS,
}

const LABEL_CONTEXTS = [
  {
    key: 'list',
    get title(): string {
      return m.fields_view_context_list()
    },
  },
  {
    key: 'filter',
    get title(): string {
      return m.common_filters()
    },
  },
  {
    key: 'form',
    get title(): string {
      return m.menus_type_form()
    },
  },
  {
    key: 'detail',
    get title(): string {
      return m.fields_permission_context_detail()
    },
  },
] as const

type FieldViewProps = {
  readonly data: WorkspaceFieldShowResponse
}

export function FieldView({ data }: FieldViewProps): React.JSX.Element {
  const typeLabel = optionLabel(FIELD_TYPE_OPTIONS, data.type)

  let formatLabel: string | null = null
  if (data.format) {
    formatLabel = optionLabel(
      FORMAT_OPTIONS_BY_TYPE[data.type] ?? [],
      data.format,
    )
  }

  let requiredVariant: 'default' | 'secondary' = 'secondary'
  if (data.required) requiredVariant = 'default'

  return (
    <section
      className="flex flex-col gap-4 p-2"
      data-testid="field-detail-view"
    >
      <DescriptionList className="[&_dd]:text-muted-foreground">
        <DescriptionItem label={m.fields_field_view_display_title()}>
          <span className="whitespace-pre-wrap">{data.name || '-'}</span>
        </DescriptionItem>

        <DescriptionItem label={m.fields_field_view_title_list()}>
          <span className="whitespace-pre-wrap">
            {resolveFieldLabel(data, 'list')}
          </span>
        </DescriptionItem>
      </DescriptionList>

      {data.label && (
        <Accordion
          defaultValue={['labels']}
          className="rounded-lg border"
        >
          <AccordionItem
            value="labels"
            className="px-3"
          >
            <AccordionTrigger className="py-3 hover:no-underline">
              {m.fields_field_view_labels_context()}
            </AccordionTrigger>
            <AccordionContent>
              <dl className="grid gap-2 text-sm">
                {LABEL_CONTEXTS.map((context) => (
                  <div
                    key={context.key}
                    className="flex justify-between gap-2"
                  >
                    <dt className="text-muted-foreground">{context.title}</dt>
                    <dd>{data.label?.[context.key] ?? '-'}</dd>
                  </div>
                ))}
              </dl>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      )}

      <DescriptionList className="[&_dd]:text-muted-foreground">
        <DescriptionItem label={m.fields_field_view_slug()}>
          <span className="break-all">{data.slug || '-'}</span>
        </DescriptionItem>

        {data.tip && (
          <DescriptionItem label={m.fields_field_view_field_hint()}>
            <span className="whitespace-pre-wrap">{data.tip}</span>
          </DescriptionItem>
        )}

        <DescriptionItem label={m.common_type()}>{typeLabel}</DescriptionItem>

        {data.type === FIELD_TYPE.HTML_CONTENT && (
          <DescriptionItem label={m.fields_field_view_html_content()}>
            <RichText content={data.htmlContent ?? ''} />
          </DescriptionItem>
        )}

        {formatLabel && (
          <DescriptionItem label={m.fields_field_view_format()}>
            {formatLabel}
          </DescriptionItem>
        )}

        {data.defaultValue && (
          <DescriptionItem label={m.fields_field_view_default_value()}>
            {data.defaultValue}
          </DescriptionItem>
        )}

        <DescriptionItem
          label={m.fields_field_view_settings()}
          className="gap-2"
        >
          <div className="flex flex-wrap gap-2">
            <Badge variant={requiredVariant}>
              {data.required && m.fields_field_view_required()}
              {!data.required && m.common_optional()}
            </Badge>
            {data.multiple && (
              <Badge variant="outline">
                {m.fields_field_view_multiple_values()}
              </Badge>
            )}
            {isFieldShownInContext(data, 'list') && (
              <Badge variant="outline">{m.fields_field_view_show_list()}</Badge>
            )}
            {data.showInFilter && (
              <Badge variant="outline">
                {m.fields_field_view_allow_filter()}
              </Badge>
            )}
            {isFieldShownInContext(data, 'form') && (
              <Badge variant="outline">
                {m.fields_field_view_show_forms()}
              </Badge>
            )}
            {isFieldShownInContext(data, 'detail') && (
              <Badge variant="outline">
                {m.fields_field_view_show_details()}
              </Badge>
            )}
          </div>
        </DescriptionItem>

        {data.type === FIELD_TYPE.DROPDOWN &&
          (data.dropdown?.length ?? 0) > 0 && (
            <DescriptionItem label={m.fields_field_view_dropdown_options()}>
              <div className="flex flex-wrap gap-1">
                {data.dropdown.map((opt) => {
                  const colorStyle = getDropdownContrastStyle(opt.color)
                  let badgeClassName: string | undefined =
                    'text-muted-foreground'
                  if (colorStyle) badgeClassName = undefined
                  return (
                    <Badge
                      key={opt.id}
                      variant="outline"
                      className={badgeClassName}
                      style={colorStyle}
                    >
                      {opt.label}
                    </Badge>
                  )
                })}
              </div>
            </DescriptionItem>
          )}

        {data.type === FIELD_TYPE.RELATIONSHIP && data.relationship && (
          <DescriptionItem label={m.fields_field_view_relationship()}>
            <p>
              {m.fields_field_view_table({
                slug: data.relationship.table.slug,
              })}
            </p>
            <p>
              {m.fields_field_view_field({
                slug: data.relationship.field.slug,
              })}
            </p>
            <p>
              {m.fields_field_view_order()}{' '}
              {data.relationship.order === 'asc' &&
                m.fields_field_view_ascending()}
              {data.relationship.order !== 'asc' &&
                m.fields_field_view_descending()}
            </p>
            {data.relationship.customLabel &&
              (data.relationship.labelParts?.length ?? 0) > 0 && (
                <p>
                  {m.fields_field_view_custom_label()}{' '}
                  {data.relationship.labelParts
                    ?.map((part) => part.label || part.path)
                    .join(data.relationship.labelSeparator || ' - ')}
                </p>
              )}
          </DescriptionItem>
        )}

        {data.type === FIELD_TYPE.CATEGORY &&
          (data.category?.length ?? 0) > 0 && (
            <DescriptionItem label={m.fields_field_view_categories()}>
              {m.fields_field_view_categories_configured({
                count: data.category.length,
              })}
            </DescriptionItem>
          )}

        {data.type === FIELD_TYPE.FIELD_GROUP && data.group && (
          <DescriptionItem label={m.fields_field_view_group_table()}>
            {data.group.slug}
          </DescriptionItem>
        )}
      </DescriptionList>

      {data.trashed && (
        <Alert variant="warning">
          <AlertDescription>
            {m.fields_field_view_field_trash()}
          </AlertDescription>
        </Alert>
      )}
    </section>
  )
}
