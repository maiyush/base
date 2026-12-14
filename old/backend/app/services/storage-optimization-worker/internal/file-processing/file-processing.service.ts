import { Service } from 'fastify-decorators'
import sharp from 'sharp'
const MAX_DIMENSION = 1200
const WEBP_QUALITY = 80

/**
 * Pixel cap of the input image, at ~50 megapixels.
 *
 * The sharp default is 0x3FFF x 0x3FFF (~268 MP), and the output here is reduced
 * to 1200px anyway: a 60000x60000 PNG fits in ~40 KB
 * compressed, passed the upload cap and brought down the worker when
 * decompressed. 50 MP still comfortably covers a camera photo (~8600x5800).
 */
const MAX_INPUT_PIXELS = 50_000_000

/**
 * Image conversion to resized WebP.
 *
 * It no longer receives the request file: in the multipart upload the binary goes
 * straight from the browser to the target and never goes through the application. The caller
 * is the optimization queue worker, over the already written object.
 */
@Service()
export default class SharpFileProcessingService {
  async optimize(buffer: Buffer): Promise<Buffer> {
    return sharp(buffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      // Explicit: the default is `'warning'`, and a real user image emits
      // warnings frequently. `'error'` refuses the corrupted file without
      // refusing what only has broken metadata.
      failOn: 'error',
    })
      .resize(MAX_DIMENSION, MAX_DIMENSION, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer()
  }
}
