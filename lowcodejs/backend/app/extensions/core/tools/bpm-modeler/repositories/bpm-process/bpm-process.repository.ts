import type { Merge } from '@lowcodejs/shared'

import type {
  BpmElement,
  PublishedBpmProcess,
} from '#extensions/core/tools/bpm-modeler/bpm-process.types'

/** A process of its owner: the id alone finds nothing (`domain.md` §5.1). */
export type BpmProcessOwnedCriteria = {
  readonly id: string
  readonly owner: string
}

export type BpmProcessSortDirection = 'asc' | 'desc'

/** The filter of the listing: the owner's processes, live or in the trash. */
export type BpmProcessListCriteria = {
  readonly owner: string
  readonly trashed: boolean
  /** Matches the title, case-insensitive; already normalized for a regex. */
  readonly search?: string
}

/** A page of the listing, sorted by stored paths. */
export type BpmProcessPageCriteria = Merge<
  BpmProcessListCriteria,
  {
    readonly sort: Readonly<Record<string, BpmProcessSortDirection>>
    readonly skip: number
    readonly limit: number
  }
>

/** The diagram and the mapped elements: what the mapping screen works on. */
export type BpmProcessDiagram = {
  readonly id: string
  readonly xml: string
  readonly elements: BpmElement[]
}

/**
 * The BPM processes of the current workspace (`domain.md` §5). Every read and
 * write takes the owner: a process is its owner's, and someone else's id
 * answers `null` like a missing one. Reads return the published shape, with
 * the owner loaded as the grid shows it.
 */
export abstract class BpmProcessRepository {
  abstract pageMatching(
    criteria: BpmProcessPageCriteria,
  ): Promise<PublishedBpmProcess[]>

  abstract countMatching(criteria: BpmProcessListCriteria): Promise<number>

  abstract create(data: {
    title: string
    xml: string
    owner: string
  }): Promise<PublishedBpmProcess>

  /** The owner's live process. */
  abstract findOwned(
    criteria: BpmProcessOwnedCriteria,
  ): Promise<PublishedBpmProcess | null>

  /** Writes title and XML on the owner's live process; the elements stay. */
  abstract updateOwned(
    criteria: BpmProcessOwnedCriteria,
    patch: { title: string; xml: string },
  ): Promise<PublishedBpmProcess | null>

  /** Moves the owner's process to (or out of) the trash. */
  abstract setTrashedOwned(
    criteria: BpmProcessOwnedCriteria,
    trashed: boolean,
    at: Date | null,
  ): Promise<PublishedBpmProcess | null>

  /** Deletes for good, only what is already in the trash. */
  abstract deleteTrashedOwned(
    criteria: BpmProcessOwnedCriteria,
  ): Promise<PublishedBpmProcess | null>

  /** The diagram of the owner's live process, elements normalized. */
  abstract findOwnedDiagram(
    criteria: BpmProcessOwnedCriteria,
  ): Promise<BpmProcessDiagram | null>

  /** Replaces the mapped elements of the process. */
  abstract saveElements(id: string, elements: BpmElement[]): Promise<void>
}
