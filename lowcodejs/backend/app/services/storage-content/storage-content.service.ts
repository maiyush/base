import { Service } from 'fastify-decorators'
import { fileTypeFromBuffer } from 'file-type'

import { StorageConfigContract } from '#services/storage-config/storage-config.contract'

/**
 * How many bytes from the start of the object are enough to find the magic
 * number: the size `file-type` uses in its examples (`readChunk(..., {length: 4100})`).
 */
export const CONTENT_SNIFF_BYTES = 4100

/**
 * Signature family of each extension that has a magic number. More than one
 * extension falls into the same family when the format is the same inside:
 * `.docx` is a zip, `.doc` is a Compound File, `.mov` and `.mp4` are ISO BMFF.
 * An extension not listed here has no signature (text, CSV, JSON, SVG, HTML)
 * and passes unchecked.
 */
const SIGNATURE_FAMILY: Readonly<Record<string, string>> = {
  jpg: 'jpg',
  jpeg: 'jpg',
  png: 'png',
  apng: 'png',
  gif: 'gif',
  webp: 'webp',
  bmp: 'bmp',
  tif: 'tif',
  tiff: 'tif',
  heic: 'heic',
  pdf: 'pdf',
  rtf: 'rtf',
  zip: 'zip',
  docx: 'zip',
  docm: 'zip',
  xlsx: 'zip',
  xlsm: 'zip',
  pptx: 'zip',
  pptm: 'zip',
  odt: 'zip',
  ods: 'zip',
  doc: 'cfb',
  xls: 'cfb',
  ppt: 'cfb',
  cfb: 'cfb',
  rar: 'rar',
  '7z': '7z',
  gz: 'gz',
  'tar.gz': 'gz',
  tar: 'tar',
  mp3: 'mp3',
  wav: 'wav',
  ogg: 'ogg',
  oga: 'ogg',
  ogv: 'ogg',
  ogm: 'ogg',
  ogx: 'ogg',
  mp4: 'iso-media',
  mov: 'iso-media',
  m4v: 'iso-media',
  m4a: 'iso-media',
  m4p: 'iso-media',
  m4b: 'iso-media',
  webm: 'matroska',
  mkv: 'matroska',
}

/**
 * Checks the stored content against the extension declared in `create`
 * (`backend.md` §5.4). The extension is the client's choice; the object's
 * first bytes are what it actually sent.
 */
@Service()
export default class StorageContentService {
  constructor(private readonly config: StorageConfigContract) {}

  /**
   * `false` when the extension has a known signature (image, PDF, archive,
   * media) and the bytes belong to another family, or to none. An extension
   * without a signature (text, CSV, JSON) passes: there is no magic number to check.
   */
  async matchesDeclared(input: {
    readonly head: Uint8Array
    readonly originalName: string
  }): Promise<boolean> {
    const declared =
      SIGNATURE_FAMILY[this.config.safeExtension(input.originalName)]
    if (declared === undefined) return true

    // https://github.com/sindresorhus/file-type#filetypefrombufferbuffer-options
    // — the type comes from the magic number in the first bytes; `undefined`
    // when none matches, and the declared extension required one.
    const detected = await fileTypeFromBuffer(input.head)
    if (detected === undefined) return false

    return SIGNATURE_FAMILY[detected.ext] === declared
  }
}
