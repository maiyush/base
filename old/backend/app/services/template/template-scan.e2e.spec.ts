import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { TemplateContract } from '#services/template/template.contract'
import TemplateService from '#services/template/template.service'
import { fromContainer } from '#tests/di-fixtures'

const templates = fromContainer<TemplateContract>(TemplateService)

const MANIFEST = {
  id: 'acme',
  name: 'Acme',
  version: '1.0.0',
  author: 'Acme',
  fonts: [
    { family: 'Inter', file: 'inter.woff2', weight: '400', style: 'normal' },
  ],
  supports: { darkMode: true },
  customizable: ['primary'],
}
const THEME = ':root[data-template="acme"] { --primary: oklch(0.4 0.1 200); }'

async function write(
  root: string,
  id: string,
  manifest: object,
  css: string,
): Promise<void> {
  const dir = join(root, id)
  await mkdir(join(dir, 'fonts'), { recursive: true })
  await writeFile(join(dir, 'template.json'), JSON.stringify(manifest))
  await writeFile(join(dir, 'theme.css'), css)
}

describe('template scan', () => {
  let root = ''

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'templates-'))
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('reads every template folder of the repository', async () => {
    const service = templates()
    const onDisk = (
      await readdir(join(process.cwd(), '..', 'templates'), {
        withFileTypes: true,
      })
    ).filter((each) => each.isDirectory())

    const result = await service.load(join(process.cwd(), '..', 'templates'))

    expect(onDisk.length).toBeGreaterThan(0)
    expect(result.loaded + result.invalid).toBe(onDisk.length)
    expect(result.invalid).toBe(0)
    expect(await service.find('default')).not.toBeNull()
  })

  it('ignores an invalid manifest and keeps the valid ones', async () => {
    await write(root, 'acme', MANIFEST, THEME)
    await write(
      root,
      'broken',
      { ...MANIFEST, id: 'broken', version: 'x' },
      THEME,
    )

    const service = templates()
    const result = await service.load(root)

    expect(result).toEqual({ loaded: 1, invalid: 1 })
    expect(await service.find('broken')).toBeNull()
  })

  it('ignores a manifest whose id does not match the folder', async () => {
    await write(root, 'other', MANIFEST, THEME)

    const result = await templates().load(root)

    expect(result).toEqual({ loaded: 0, invalid: 1 })
  })

  it('ignores a theme with a forbidden selector or @import', async () => {
    await write(root, 'acme', MANIFEST, 'body { --a: 1; }')
    await write(root, 'imp', { ...MANIFEST, id: 'imp' }, '@import "x.css";')

    const result = await templates().load(root)

    expect(result).toEqual({ loaded: 0, invalid: 2 })
  })

  it('serves only the files the manifest declares', async () => {
    await write(root, 'acme', MANIFEST, THEME)
    await writeFile(join(root, 'acme', 'fonts', 'inter.woff2'), 'x')
    await writeFile(join(root, 'acme', 'fonts', 'secret.woff2'), 'x')
    const service = templates()
    await service.load(root)

    expect(await service.asset('acme', 'inter.woff2')).toMatchObject({
      mime: 'font/woff2',
    })
    expect(await service.asset('acme', 'secret.woff2')).toBeNull()
    expect(await service.asset('acme', '../template.json')).toBeNull()
    expect(await service.asset('acme', 'theme.css')).toBeNull()
  })

  it('falls back to the default when the template left the disk', async () => {
    await write(
      root,
      'default',
      { ...MANIFEST, id: 'default' },
      THEME.replace('acme', 'default'),
    )
    const service = templates()
    await service.load(root)

    const entry = await service.resolve('gone')

    expect(entry?.manifest.id).toBe('default')
  })
})
