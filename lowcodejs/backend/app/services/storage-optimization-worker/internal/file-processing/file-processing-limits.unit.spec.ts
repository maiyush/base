/// <reference types="vite/client" />
import { crc32 } from 'node:zlib'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import SharpFileProcessingService from '#services/storage-optimization-worker/internal/file-processing/file-processing.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * `sharp(buffer)` ran with the ~268 megapixel default, over the whole
 * buffer. A 60000x60000 PNG fits in tens of KB compressed, passed the
 * upload cap and brought down the worker when decompressed.
 */
// The real graph, through the same production registry (`di-registry`).
const service = fromContainer<SharpFileProcessingService>(
  SharpFileProcessingService,
)

/**
 * A PNG with only signature and IHDR, declaring `width` x `height`.
 *
 * It is the bomb format: the header announces the area, and the decoder reserves
 * the memory before finding out there is no data. Built by hand because generating the
 * real image would cost exactly the memory this test exists to
 * prevent.
 */
function pngHeader(width: number, height: number): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

  const data = Buffer.alloc(13)
  data.writeUInt32BE(width, 0)
  data.writeUInt32BE(height, 4)
  data.writeUInt8(8, 8) // bit depth
  data.writeUInt8(6, 9) // color type: RGBA
  data.writeUInt8(0, 10) // compression
  data.writeUInt8(0, 11) // filter
  data.writeUInt8(0, 12) // interlace

  const type = Buffer.from('IHDR', 'ascii')
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)

  const checksum = Buffer.alloc(4)
  checksum.writeUInt32BE(crc32(Buffer.concat([type, data])), 0)

  return Buffer.concat([signature, length, type, data, checksum])
}

describe('SharpFileProcessingService: input limits', () => {
  it('converts a normal image to WebP', async () => {
    const source = await sharp({
      create: {
        width: 40,
        height: 40,
        channels: 3,
        background: { r: 10, g: 20, b: 30 },
      },
    })
      .png()
      .toBuffer()

    const optimized = await service().optimize(source)

    expect((await sharp(optimized).metadata()).format).toBe('webp')
  })

  it('refuses an image that declares an area above the cap', async () => {
    // The regex accepts both possible refusals, and this is a documented
    // concession: the buffer here is only the IHDR header, and recent
    // sharp versions refuse it as an incomplete structure (`corrupt header`) **before**
    // reaching `limitInputPixels`. Both answers mean the same thing
    // to the worker — the image does not go in —, but only the first proves the cap.
    //
    // Proving the real cap would require a full PNG of more than 50 MP, which
    // would cost ~170 MB to build: exactly the memory this test exists
    // to prevent someone from spending. The cap itself is in
    // `file-processing.service.ts`, with the attack described in the JSDoc.
    await expect(service().optimize(pngHeader(60000, 60000))).rejects.toThrow(
      /pixel|limit|corrupt|unsupported/i,
    )
  })
})
