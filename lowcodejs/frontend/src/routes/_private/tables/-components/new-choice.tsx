import {
  CopyIcon,
  DatabaseIcon,
  FileArrowUpIcon,
  FileCodeIcon,
} from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import type { LinkProps } from '@tanstack/react-router'
import React from 'react'

import {
  PageHeader,
  PageHeaderBack,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '#/components/ui/item'
import { m } from '#/paraglide/messages.js'

import { GoogleDriveImportCard } from './google-drive-import/google-drive-import-dialog'

/**
 * The table creation paths.
 *
 * A list, not four glued `<button>`s: the card markup is identical on all
 * four, and the third copy was already one too many. What changes between them fits
 * in these four fields.
 */
const CHOICES: ReadonlyArray<{
  readonly to: LinkProps['to']
  readonly icon: React.ComponentType<{ className?: string }>
  readonly title: () => string
  readonly description: () => string
  readonly testId: string
}> = [
  {
    to: '/tables/clone',
    icon: CopyIcon,
    title: m.tables_new_choice_model_title,
    description: m.tables_new_choice_model_description,
    testId: 'new-table-use-model-card',
  },
  {
    to: '/tables/new/blank',
    icon: DatabaseIcon,
    title: m.tables_new_choice_blank_title,
    description: m.tables_new_choice_blank_description,
    testId: 'new-table-create-card',
  },
  {
    to: '/tables/schema-import',
    icon: FileCodeIcon,
    title: m.tables_schema_import_page_title,
    description: m.tables_new_choice_schema_description,
    testId: 'new-table-schema-import-card',
  },
  {
    to: '/tables/import-file',
    icon: FileArrowUpIcon,
    title: m.tables_import_file_page_title,
    description: m.tables_import_file_page_description,
    testId: 'new-table-from-file-card',
  },
]

export function TableNewChoice(): React.JSX.Element {
  // Title and back: the screen was just the four cards, without an `h1` nor a way
  // back to the list.
  return (
    <PageShell data-testid="new-table-page">
      <PageShellHeader borderBottom={false}>
        <PageHeader>
          <PageHeaderBack
            data-testid="new-table-back-btn"
            nativeButton={false}
            render={
              <Link
                role={undefined}
                to="/tables"
                search={{ page: 1, perPage: 50 }}
              />
            }
          />
          <PageHeaderTitle>{m.tables_new_choice_new_table()}</PageHeaderTitle>
        </PageHeader>
      </PageShellHeader>
      <PageShellContent className="items-center py-4">
        {/* Design system `Item` with `render={<Link />}`: it really navigates
            (opens in a new tab, shows the destination). On mobile it is a compact list
            (icon on the left); from md up, a centered card. */}
        <div className="my-auto grid w-full max-w-6xl grid-cols-1 gap-3 px-4 md:grid-cols-2 md:gap-6 lg:grid-cols-4">
          {CHOICES.map((choice) => (
            <Item
              key={choice.testId}
              variant="outline"
              data-testid={choice.testId}
              render={<Link to={choice.to} />}
              className="hover:border-primary md:flex-col md:justify-center md:gap-4 md:rounded-2xl md:p-10 md:text-center md:hover:shadow-lg"
            >
              <ItemMedia
                variant="icon"
                className="bg-primary/10 text-primary md:size-14 md:group-has-data-[slot=item-description]/item:translate-y-0 md:group-has-data-[slot=item-description]/item:self-center md:rounded-full md:[&_svg]:size-6"
              >
                <choice.icon />
              </ItemMedia>
              <ItemContent className="md:items-center">
                <ItemTitle className="md:text-lg md:font-semibold">
                  {choice.title()}
                </ItemTitle>
                <ItemDescription className="md:line-clamp-none md:text-center">
                  {choice.description()}
                </ItemDescription>
              </ItemContent>
            </Item>
          ))}
          <GoogleDriveImportCard />
        </div>
      </PageShellContent>
    </PageShell>
  )
}
