import type { MultipartFile } from '@fastify/multipart'
import type { MultipartFields } from '@fastify/multipart'
import type { FastifyRequest } from 'fastify'
import { Service } from 'fastify-decorators'

/**
 * The file of a multipart request, read whole. `missing` when no
 * file came; `too-large` when it went past the requested cap (the fields that
 * came before the file stay readable). The status and the `code`
 * of each case belong to the route, and stay in the controller.
 */
export type MultipartRead =
  | { readonly kind: 'missing' }
  | { readonly kind: 'too-large'; readonly fields: MultipartFields }
  | {
      readonly kind: 'file'
      readonly buffer: Buffer
      readonly filename: string
      readonly mimetype: string
      readonly fields: MultipartFields
    }

/**
 * Reading the upload file (floor of `backend.md` §1.1). The route `bodyLimit`
 * does not limit a multipart part: the route cap goes to `fileSize` here, and
 * the file above it becomes `too-large` instead of being read up to the kernel global
 * limit.
 */
@Service()
export default class MultipartService {
  /**
   * Walks every part instead of stopping at the first file (`request.file()`):
   * the parser raises the `files`/`fields`/`parts` limit of the kernel on the
   * part that crosses it, and only a consumer still iterating sees the error.
   * With `request.file()` a second file was dropped in silence and the route
   * answered 201. The limit error goes up as is; `exceptions/handler.ts`
   * translates it.
   * _doc-lib/fastify-plugins.md#@fastify/multipart
   * https://raw.githubusercontent.com/fastify/fastify-multipart/HEAD/README.md
   */
  async readFile(
    request: FastifyRequest,
    maxBytes?: number,
  ): Promise<MultipartRead> {
    let options = {}
    if (maxBytes !== undefined) options = { limits: { fileSize: maxBytes } }

    let read: MultipartRead = { kind: 'missing' }
    for await (const part of request.parts(options)) {
      if (part.type !== 'file') continue

      read = await this.buffer(request, part, maxBytes)
      if (read.kind === 'too-large') return read
    }
    return read
  }

  /** The text of a plain (non-file) multipart field, or `null` when absent or sent as a file. */
  fieldText(fields: MultipartFields, name: string): string | null {
    const field: unknown = Object.fromEntries(Object.entries(fields))[name]
    if (
      !field ||
      typeof field !== 'object' ||
      !('value' in field) ||
      typeof field.value !== 'string'
    )
      return null
    return field.value
  }

  private async buffer(
    request: FastifyRequest,
    file: MultipartFile,
    maxBytes: number | undefined,
  ): Promise<MultipartRead> {
    try {
      const buffer = await file.toBuffer()
      return {
        kind: 'file',
        buffer,
        filename: file.filename,
        mimetype: file.mimetype,
        fields: file.fields,
      }
    } catch (error) {
      const tooLarge =
        error instanceof request.server.multipartErrors.RequestFileTooLargeError
      if (maxBytes !== undefined && tooLarge) {
        return { kind: 'too-large', fields: file.fields }
      }
      throw error
    }
  }
}
