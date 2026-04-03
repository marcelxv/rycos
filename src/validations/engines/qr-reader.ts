import sharp from 'sharp'

const MAX_DIMENSION = 2000

type ScanFn = (buf: ArrayBuffer, width: number, height: number) => Promise<Array<{ decode(): string }>>

let scanGray: ScanFn | null = null

async function getScanFn(): Promise<ScanFn> {
  if (!scanGray) {
    const zbar: any = await Function('return import("@undecaf/zbar-wasm")')()
    scanGray = zbar.scanGrayBuffer as ScanFn
  }
  return scanGray
}

interface Strategy {
  name: string
  maxDimension: number
  preprocess?: (p: sharp.Sharp) => sharp.Sharp
}

async function tryDecode(buffer: Buffer, strategy: Strategy): Promise<string | null> {
  let pipeline = sharp(buffer).rotate()

  if (strategy.preprocess) {
    pipeline = strategy.preprocess(pipeline)
  }

  const { data, info } = await pipeline
    .resize(strategy.maxDimension, strategy.maxDimension, { fit: 'inside' })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const scan = await getScanFn()
  const arrayBuffer = new ArrayBuffer(data.byteLength)
  new Uint8Array(arrayBuffer).set(data)

  const results = await scan(arrayBuffer, info.width, info.height)
  return results[0]?.decode() ?? null
}

const STRATEGIES: Strategy[] = [
  { name: 'original', maxDimension: 2000 },
  { name: 'sharpen', maxDimension: 2000, preprocess: (p) => p.sharpen({ sigma: 2 }) },
  { name: 'normalise', maxDimension: 2000, preprocess: (p) => p.normalise() },
  { name: 'normalise+sharpen', maxDimension: 2000, preprocess: (p) => p.normalise().sharpen({ sigma: 2 }) },
  { name: 'threshold-160', maxDimension: 2000, preprocess: (p) => p.threshold(160) },
  { name: 'threshold-140', maxDimension: 2000, preprocess: (p) => p.threshold(140) },
  { name: 'threshold-128', maxDimension: 2000, preprocess: (p) => p.threshold(128) },
  { name: 'threshold-100', maxDimension: 2000, preprocess: (p) => p.threshold(100) },
  { name: 'threshold-180', maxDimension: 2000, preprocess: (p) => p.threshold(180) },
  { name: 'high-contrast', maxDimension: 2000, preprocess: (p) => p.linear(1.5, -30) },
  { name: 'median+threshold', maxDimension: 2000, preprocess: (p) => p.median(3).threshold(128) },
  { name: 'median+threshold-160', maxDimension: 2000, preprocess: (p) => p.median(3).threshold(160) },
  { name: 'original-large', maxDimension: 3000 },
  { name: 'sharpen-large', maxDimension: 3000, preprocess: (p) => p.sharpen({ sigma: 3 }) },
]

/**
 * Attempts to detect and read a QR code from an image buffer
 * using ZBar (compiled to WASM). Tries multiple preprocessing
 * strategies with increasing aggressiveness.
 */
export async function readQrFromImage(buffer: Buffer): Promise<string | null> {
  try {
    const metadata = await sharp(buffer).metadata()
    console.log(`[QR Reader] Image: ${metadata.width}x${metadata.height}, format: ${metadata.format}`)

    for (const strategy of STRATEGIES) {
      try {
        const result = await tryDecode(buffer, strategy)
        if (result) {
          console.log(`[QR Reader] Decoded with strategy "${strategy.name}": ${result.slice(0, 80)}...`)
          return result
        }
      } catch (err) {
        console.warn(`[QR Reader] Strategy "${strategy.name}" failed:`, err)
      }
    }

    console.log(`[QR Reader] No QR code found after ${STRATEGIES.length} strategies`)
    return null
  } catch (err) {
    console.error('[QR Reader] Fatal error:', err)
    return null
  }
}
