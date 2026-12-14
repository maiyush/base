import { uploadFileMultipart } from '#/lib/upload-transport'
import { m } from '#/paraglide/messages.js'

/**
 * The same limits as the backend `sharp`
 * (`services/storage/internal/file-processing/file-processing.service.ts`).
 * Converting here does not remove the conversion there: whoever calls `POST /files`
 * without a browser still sends the original, and the queue is the only net that
 * catches that case.
 */
const MAX_DIMENSION = 1200
const WEBP_QUALITY = 0.8

/**
 * What the backend would convert (`storage-config.service.ts`). SVG is left out
 * on purpose: rasterizing would destroy the vector.
 */
const CONVERTIBLE_MIMETYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/bmp',
  'image/tiff',
])

function toWebpName(name: string): string {
  const withoutExtension = name.replace(/\.[^./\\]+$/, '')
  return `${withoutExtension}.webp`
}

function drawToCanvas(bitmap: ImageBitmap): HTMLCanvasElement {
  const scale = Math.min(
    1,
    MAX_DIMENSION / Math.max(bitmap.width, bitmap.height),
  )
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)

  const context = canvas.getContext('2d')
  if (!context) throw new Error(m.editor_image_canvas_unavailable())
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

  return canvas
}

async function toWebpBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/webp', WEBP_QUALITY)
  })
}

/**
 * Shrinks the image to at most 1200px and converts it to WebP **before** uploading.
 *
 * What the browser saves here is the uploader's bandwidth, the only one the
 * server queue (which only runs after the file has fully arrived) does not
 * save.
 *
 * A failure at any point returns the original file: conversion must not
 * block the upload.
 */
async function optimizeImage(file: File): Promise<File> {
  if (!CONVERTIBLE_MIMETYPES.has(file.type)) return file

  try {
    const bitmap = await createImageBitmap(file)
    const canvas = drawToCanvas(bitmap)
    bitmap.close()

    const blob = await toWebpBlob(canvas)
    if (!blob) return file
    // A small, already optimized PNG tends to grow as WebP.
    if (blob.size >= file.size) return file

    return new File([blob], toWebpName(file.name), { type: 'image/webp' })
  } catch {
    return file
  }
}

/**
 * Uploads the image pasted or picked in the editor and returns the URL to insert.
 *
 * It goes through the same chunked upload as the rest of the system: the image
 * goes straight to storage, without passing through the API.
 */
export async function uploadFile(file: File): Promise<string> {
  const optimized = await optimizeImage(file)
  const storage = await uploadFileMultipart(optimized)
  return storage.url
}
