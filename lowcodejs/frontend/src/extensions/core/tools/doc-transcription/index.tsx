import { SlidersIcon, TextTIcon } from '@phosphor-icons/react'
import React, { Suspense } from 'react'

import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { Skeleton } from '#/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { ConfigTab } from './-config-tab'
import { FillButton } from './-fill-button'
import { TranscriptionTab } from './-transcription-tab'

function TabSkeleton(): React.JSX.Element {
  return (
    <div className="flex flex-col gap-4 p-4">
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  )
}

type Props = {
  slot?: string
  table?: WorkspaceTableShowResponse
  slug?: string
  onFillFields?: (data: Record<string, string | null>) => void
}

export default function DocTranscriptionTool({
  slot,
  onFillFields,
}: Props): React.JSX.Element {
  // When rendered in a slot (e.g. table.row.create), it shows only the fill button
  if (slot) {
    return (
      <Suspense fallback={null}>
        <FillButton onFillFields={onFillFields} />
      </Suspense>
    )
  }

  return (
    <PageShell data-testid="tool-doc-transcription">
      <PageShellHeader>
        <PageHeader>
          <PageHeaderTitle>
            {m.doc_transcription_document_transcription()}
          </PageHeaderTitle>
        </PageHeader>
      </PageShellHeader>

      <PageShellContent className="p-4">
        <Tabs defaultValue="transcricao">
          <TabsList className="mb-4">
            <TabsTrigger
              value="transcricao"
              className="gap-2"
            >
              <TextTIcon data-icon="inline-start" />
              {m.doc_transcription_transcription()}
            </TabsTrigger>
            <TabsTrigger
              value="configuracoes"
              className="gap-2"
            >
              <SlidersIcon data-icon="inline-start" />
              {m.doc_transcription_settings()}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="transcricao">
            <Suspense fallback={<TabSkeleton />}>
              <TranscriptionTab />
            </Suspense>
          </TabsContent>

          <TabsContent value="configuracoes">
            <Suspense fallback={<TabSkeleton />}>
              <ConfigTab />
            </Suspense>
          </TabsContent>
        </Tabs>
      </PageShellContent>
    </PageShell>
  )
}
