import { describe, expect, it } from 'vitest'

import { StorageUrlRewrite } from '#hooks/presigned-url/presigned-url.service'

/**
 * The rich text editor stores the **signed** URL inside the field HTML
 * (`rich-editor/upload.ts` returns `storage.url`), and the HTML goes to Mongo.
 * The signature expires in one hour and the re-signing hook only saw
 * file documents, never text: the image pasted into the comment became a permanent
 * 403.
 */
describe('extractStorageKeys', () => {
  it('finds the key even with the host of another installation and an expired signature', () => {
    const html =
      '<p>olha</p><img src="https://api.antiga.example.com/storage/' +
      'a1b2c3d4e5f60718293a4b5c6d7e8f90.webp?expires=1700000000&signature=dead">'

    expect(StorageUrlRewrite.extractStorageKeys(html)).toEqual([
      'a1b2c3d4e5f60718293a4b5c6d7e8f90.webp',
    ])
  })

  it('finds a key with an environment prefix, which has two segments', () => {
    const html =
      '<img src="http://localhost:3000/storage/contabil/' +
      'a1b2c3d4e5f60718293a4b5c6d7e8f90.png">'

    expect(StorageUrlRewrite.extractStorageKeys(html)).toEqual([
      'contabil/a1b2c3d4e5f60718293a4b5c6d7e8f90.png',
    ])
  })

  it('does not repeat the same key cited twice', () => {
    const html =
      '<img src="https://a.example/storage/aa11.webp">' +
      '<img src="https://b.example/storage/aa11.webp?expires=1&signature=x">'

    expect(StorageUrlRewrite.extractStorageKeys(html)).toEqual(['aa11.webp'])
  })

  it('refuses traversal before it becomes a signature', () => {
    const html = '<img src="https://api.example/storage/../../etc/passwd">'

    expect(StorageUrlRewrite.extractStorageKeys(html)).toEqual([])
  })

  // What cannot happen: rewriting a third-party image.
  it('ignores a URL that is not a storage one', () => {
    const html =
      '<img src="https://cdn.terceiro.example/imagens/foto.png">' +
      '<a href="https://exemplo.com/storage-de-dados">texto</a>'

    expect(StorageUrlRewrite.extractStorageKeys(html)).toEqual([])
  })
})

describe('rewriteEmbeddedStorageUrls', () => {
  it('troca a URL inteira, descartando a query vencida', () => {
    const html =
      '<img src="https://api.antiga.example/storage/aa11.webp' +
      '?expires=1700000000&signature=dead" width="600">'
    const signed = new Map([
      [
        'aa11.webp',
        'https://api.nova.example/storage/aa11.webp?expires=9&signature=vivo',
      ],
    ])

    expect(StorageUrlRewrite.rewriteEmbeddedStorageUrls(html, signed)).toBe(
      '<img src="https://api.nova.example/storage/aa11.webp' +
        '?expires=9&signature=vivo" width="600">',
    )
  })

  it('rewrites several images of the same text', () => {
    const html =
      '<img src="https://a.example/storage/um.webp">' +
      '<p>meio</p>' +
      '<img src="https://a.example/storage/dois.png?signature=velha">'
    const signed = new Map([
      ['um.webp', 'https://nova/storage/um.webp?signature=a'],
      ['dois.png', 'https://nova/storage/dois.png?signature=b'],
    ])

    expect(StorageUrlRewrite.rewriteEmbeddedStorageUrls(html, signed)).toBe(
      '<img src="https://nova/storage/um.webp?signature=a">' +
        '<p>meio</p>' +
        '<img src="https://nova/storage/dois.png?signature=b">',
    )
  })

  // A key without a Storage document does not enter the map: the URL stays as it is, and
  // the route answers 404 telling the truth, instead of 403 lying.
  it('leaves intact the key that was not signed', () => {
    const html = '<img src="https://a.example/storage/sumiu.webp?signature=x">'

    expect(StorageUrlRewrite.rewriteEmbeddedStorageUrls(html, new Map())).toBe(
      html,
    )
  })
})
