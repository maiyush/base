// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { makeRow } from '#/lib/test-factories'
import { m } from '#/paraglide/messages.js'

import { KanbanRowCommentsSection } from './kanban-row-comments'

// The rich editor (Tiptap) has its own dependencies; what is under test is the
// section: a card without comments still lets you comment.
vi.mock('#/components/common/rich-editor', () => ({
  // `onEditorReady` receives only what the section uses from Tiptap: the editable DOM.
  Editor: ({
    children,
    onEditorReady,
  }: {
    readonly children: React.ReactNode
    readonly onEditorReady?: (editor: { view: { dom: HTMLElement } }) => void
  }): React.JSX.Element => (
    <div
      data-slot="editor"
      ref={(element) => {
        if (element) onEditorReady?.({ view: { dom: element } })
      }}
    >
      {children}
    </div>
  ),
  EditorBody: (): React.JSX.Element => <textarea aria-label="editor" />,
}))

afterEach(cleanup)

function renderSection(
  props: Partial<React.ComponentProps<typeof KanbanRowCommentsSection>> = {},
): { readonly onAddComment: ReturnType<typeof vi.fn> } {
  const onAddComment = vi.fn()
  render(
    <KanbanRowCommentsSection
      comments={[]}
      currentUserId="u1"
      editingCommentIndex={null}
      editingCommentText=""
      onEditStart={vi.fn()}
      onEditChange={vi.fn()}
      onEditCancel={vi.fn()}
      onSave={vi.fn()}
      onDelete={vi.fn()}
      commentText=""
      onCommentTextChange={vi.fn()}
      onAddComment={onAddComment}
      isLoaded
      {...props}
    />,
  )
  return { onAddComment }
}

describe('KanbanRowCommentsSection on a card without comments', () => {
  it('a loaded detail with an empty list shows the empty state and lets you send', () => {
    const { onAddComment } = renderSection()

    expect(
      screen.getByText(
        m.views_kanban_row_comments_no_comments_yet_write_first(),
      ),
    ).toBeTruthy()
    fireEvent.click(screen.getByTestId('kanban-comment-submit-btn'))
    expect(onAddComment).toHaveBeenCalledTimes(1)
  })

  it('a partial board row shows "loading", not "none"', () => {
    renderSection({ isLoaded: false })

    expect(
      screen.getByText(m.views_kanban_row_comments_loading_comments()),
    ).toBeTruthy()
    expect(
      screen.queryByText(
        m.views_kanban_row_comments_no_comments_yet_write_first(),
      ),
    ).toBeNull()
    expect(screen.getByTestId('kanban-comment-submit-btn')).toBeTruthy()
  })
})

describe('KanbanRowCommentsSection editing a comment', () => {
  const comment = makeRow({ _id: 'c1', autor: ['u1'], comentario: '<p>oi</p>' })

  it('shows Save and Cancel and saves through Save', () => {
    const onSave = vi.fn()
    renderSection({
      comments: [comment],
      editingCommentIndex: 0,
      editingCommentText: '<p>oi</p>',
      onSave,
    })

    expect(screen.queryByText(m.common_edit())).toBeNull()
    fireEvent.click(screen.getByTestId('kanban-comment-edit-save'))
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('Esc cancels the edit without saving', () => {
    const onSave = vi.fn()
    const onEditCancel = vi.fn()
    renderSection({
      comments: [comment],
      editingCommentIndex: 0,
      editingCommentText: '<p>oi</p>',
      onSave,
      onEditCancel,
    })

    const editable = screen
      .getByTestId('kanban-comment-edit-input')
      .querySelector('[data-slot="editor"]')
    if (!editable) throw new Error('editor missing')
    fireEvent.keyDown(editable, { key: 'Escape' })
    expect(onEditCancel).toHaveBeenCalledTimes(1)
    expect(onSave).not.toHaveBeenCalled()
  })
})
