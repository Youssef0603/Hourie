/** Longest side of a stored photo: enough to see damage or read a plate. */
export const MAX_PHOTO_SIDE = 1600
const JPEG_QUALITY = 0.8
/** Photos already this light and small are sent as they are. */
const LIGHT_ENOUGH_BYTES = 400 * 1024

export function canCompressImages(): boolean {
  return typeof createImageBitmap === 'function'
}

/** Size that fits in a square of `max`, keeping proportions; never enlarges. */
export function fittedSize(width: number, height: number, max = MAX_PHOTO_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/**
 * Shrinks a photo in the browser before it is uploaded (a 5 MB phone photo
 * becomes a few hundred KB). Anything that can't be processed, or would not
 * get lighter, is returned unchanged.
 */
export async function compressImage(file: File): Promise<File> {
  if (!canCompressImages() || !/^image\/(jpeg|png|webp)$/.test(file.type)) return file

  try {
    // from-image: phone photos keep the way up they were taken.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const { width, height } = fittedSize(bitmap.width, bitmap.height)
    if (file.size <= LIGHT_ENOUGH_BYTES && width === bitmap.width) {
      bitmap.close()
      return file
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return file
    // JPEG has no transparency: see-through areas become white, not black.
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
    context.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
    if (!blob || blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg', lastModified: file.lastModified })
  } catch {
    return file
  }
}

export function compressImages(files: File[]): Promise<File[]> {
  return Promise.all(files.map(compressImage))
}
