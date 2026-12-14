// @vitest-environment jsdom
import { act, render, waitFor } from '@testing-library/react'
import type { Editor as TiptapEditor } from '@tiptap/react'
import { describe, expect, it } from 'vitest'

import { Editor, EditorBody, EditorCharCount } from './editor'

describe('EditorCharCount', () => {
  // CMP-17/CMP-22: the count was read from `editor.storage` in render; with the
  // stable editor the React Compiler kept the first value and it stayed at 0.
  it('follows what is typed', async () => {
    let instance: TiptapEditor | null = null
    render(
      <Editor
        onEditorReady={(editor) => {
          instance = editor
        }}
      >
        <EditorBody />
        <EditorCharCount />
      </Editor>,
    )
    await waitFor(() => expect(instance).not.toBeNull())

    act(() => {
      instance?.commands.insertContent('abc')
    })

    await waitFor(() =>
      expect(
        document.querySelector('[data-slot="editor-char-count"]')?.textContent,
      ).toContain('3'),
    )
  })
})
