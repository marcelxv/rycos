import sharp from 'sharp'

export interface NormalizedImage {
  buffer: Buffer
  mimeType: string
  originalFormat: string
  width: number
  height: number
}

/**
 * Normalizes an image buffer to a format the pipeline can process reliably.
 * Critical for HEIC images from iPhones — Sharp's bundled libheif lacks the
 * HEVC codec, so we use heic-convert (WASM-based decoder) to produce lossless
 * PNG at full resolution before any QR detection or OCR.
 */
export async function normalizeImage(
  buffer: Buffer,
  mimeType: string,
): Promise<NormalizedImage> {
  const isHeic = isHeicMime(mimeType) || hasHeicSignature(buffer)

  if (isHeic) {
    return await convertHeicToPng(buffer)
  }

  // For non-HEIC, use Sharp to check format
  const metadata = await sharp(buffer).metadata()
  const originalFormat = metadata.format ?? 'unknown'

  console.log(
    `[ImageNormalizer] format=${originalFormat}, mime=${mimeType}, ` +
      `size=${metadata.width}x${metadata.height}`,
  )

  if (originalFormat === 'png' || originalFormat === 'jpeg') {
    // Already a well-supported format — return as-is
    return {
      buffer,
      mimeType,
      originalFormat,
      width: metadata.width ?? 0,
      height: metadata.height ?? 0,
    }
  }

  // Other exotic formats (WebP, TIFF, etc.) — convert to PNG via Sharp
  const pngBuffer = await sharp(buffer)
    .rotate()
    .png({ compressionLevel: 1 })
    .toBuffer()

  const pngMeta = await sharp(pngBuffer).metadata()

  console.log(
    `[ImageNormalizer] Converted ${originalFormat} -> PNG ` +
      `(${buffer.length} -> ${pngBuffer.length} bytes, ${pngMeta.width}x${pngMeta.height})`,
  )

  return {
    buffer: pngBuffer,
    mimeType: 'image/png',
    originalFormat,
    width: pngMeta.width ?? 0,
    height: pngMeta.height ?? 0,
  }
}

/**
 * Converts HEIC/HEIF to lossless PNG using heic-convert (WASM decoder).
 * This bypasses Sharp's libheif which lacks HEVC codec support on most builds.
 */
async function convertHeicToPng(buffer: Buffer): Promise<NormalizedImage> {
  console.log(`[ImageNormalizer] HEIC detected (${buffer.length} bytes), converting via heic-convert...`)

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const heicConvert = require('heic-convert') as (opts: { buffer: Uint8Array; format: 'PNG' | 'JPEG' }) => Promise<Uint8Array>

  const pngUint8 = await heicConvert({
    buffer: new Uint8Array(buffer),
    format: 'PNG',
  })

  const pngBuffer = Buffer.from(pngUint8)
  const metadata = await sharp(pngBuffer).metadata()

  console.log(
    `[ImageNormalizer] HEIC -> PNG complete ` +
      `(${buffer.length} -> ${pngBuffer.length} bytes, ${metadata.width}x${metadata.height})`,
  )

  return {
    buffer: pngBuffer,
    mimeType: 'image/png',
    originalFormat: 'heic',
    width: metadata.width ?? 0,
    height: metadata.height ?? 0,
  }
}

/**
 * Detects HEIC/HEIF by checking the file's magic bytes (ftyp box).
 * This is more reliable than MIME type, which upload clients often get wrong.
 */
function hasHeicSignature(buffer: Buffer): boolean {
  if (buffer.length < 12) return false
  // HEIC/HEIF files start with a ftyp box: bytes 4-7 are 'ftyp'
  const ftyp = buffer.toString('ascii', 4, 8)
  if (ftyp !== 'ftyp') return false
  // bytes 8-11 contain the brand
  const brand = buffer.toString('ascii', 8, 12)
  const heicBrands = ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heif']
  return heicBrands.includes(brand)
}

function isHeicMime(mimeType: string): boolean {
  const lower = mimeType.toLowerCase()
  return (
    lower === 'image/heic' ||
    lower === 'image/heif' ||
    lower === 'image/heic-sequence' ||
    lower === 'image/heif-sequence'
  )
}

/**
 * Checks if a MIME type or filename suggests a HEIC image.
 */
export function isLikelyHeic(mimeType: string, originalName: string): boolean {
  if (isHeicMime(mimeType)) return true
  const ext = originalName.toLowerCase().split('.').pop()
  return ext === 'heic' || ext === 'heif'
}

/**
 * Ensures the MIME type is correctly set for HEIC files.
 * Some upload clients (especially mobile browsers) may send
 * application/octet-stream or incorrect MIME types for HEIC files.
 */
export function correctMimeType(mimeType: string, originalName: string): string {
  if (mimeType === 'application/octet-stream' && isLikelyHeic(mimeType, originalName)) {
    return 'image/heic'
  }
  return mimeType
}
