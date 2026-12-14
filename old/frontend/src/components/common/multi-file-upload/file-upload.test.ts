import { describe, expect, it } from 'vitest'

import { createStore, matchesAccept } from './file-upload-store'

const file = (name: string, type: string): File =>
  new File(['x'], name, { type })

describe('matchesAccept', () => {
  it('case-insensitive extension: FOTO.JPG passes with .jpg', () => {
    expect(matchesAccept(file('FOTO.JPG', 'image/jpeg'), ['.jpg'])).toBe(true)
    expect(matchesAccept(file('foto.jpg', ''), ['.JPG'])).toBe(true)
  })

  it('mimetype and wildcard', () => {
    expect(matchesAccept(file('a.png', 'image/png'), ['image/*'])).toBe(true)
    expect(matchesAccept(file('a.pdf', 'application/pdf'), ['image/*'])).toBe(
      false,
    )
  })
})

describe('createStore', () => {
  it('late progress does not send a finished file back to "Enviando"', () => {
    const upload = file('a.png', 'image/png')
    const store = createStore(new Set(), new Map(), new WeakMap(), false)

    store.dispatch({ type: 'ADD_FILES', files: [upload] })
    store.dispatch({ type: 'SET_PROGRESS', file: upload, progress: 0 })
    store.dispatch({ type: 'SET_SUCCESS', file: upload })
    store.dispatch({ type: 'SET_PROGRESS', file: upload, progress: 0 })

    expect(store.getState().files.get(upload)).toMatchObject({
      progress: 100,
      status: 'success',
    })
  })

  // CMP-26: a part refused with 4xx fails at 0%, and the progress frame (rAF, one frame
  // late) still carried `progress: 0`, which the reducer let through for retries: the
  // item went back to "Enviando: 0%" and the error disappeared.
  it('a late progress frame does not undo an error; an explicit restart does', () => {
    const upload = file('a.png', 'image/png')
    const store = createStore(new Set(), new Map(), new WeakMap(), false)

    store.dispatch({ type: 'ADD_FILES', files: [upload] })
    store.dispatch({ type: 'SET_PROGRESS', file: upload, progress: 0 })
    store.dispatch({ type: 'SET_ERROR', file: upload, error: 'HTTP 403' })
    store.dispatch({
      type: 'SET_PROGRESS',
      file: upload,
      progress: 0,
      late: true,
    })
    expect(store.getState().files.get(upload)).toMatchObject({
      status: 'error',
      error: 'HTTP 403',
    })

    store.dispatch({ type: 'SET_PROGRESS', file: upload, progress: 0 })
    expect(store.getState().files.get(upload)).toMatchObject({
      status: 'uploading',
    })
  })
})
