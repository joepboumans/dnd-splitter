// Makes the app's icon files, build/icon.png and build/icon.ico, from the logo as supplied, build/logo.png (#279).
// Run it again when the logo changes: `npm run icons`. It runs in Electron, whose nativeImage reads and scales PNGs.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, nativeImage } from 'electron'

const PNG_SIZE = 512
/** What Windows shows at 100% to 250% scaling in the title bar, tray, taskbar and Explorer, each drawn for its size. */
const ICO_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]
/** Below this alpha a pixel counts as outside the hexagon. */
const VISIBLE = 8

const build = (name) => join(import.meta.dirname, '../build', name)

/** The square around everything visible in `image`, centred on it. */
function squareAround(image) {
  const { width, height } = image.getSize()
  const pixels = image.toBitmap()
  let [left, top, right, bottom] = [width, height, 0, 0]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] < VISIBLE) continue
      left = Math.min(left, x)
      right = Math.max(right, x + 1)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y + 1)
    }
  }
  const side = Math.max(right - left, bottom - top)
  return { x: Math.round((left + right - side) / 2), y: Math.round((top + bottom - side) / 2), width: side, height: side }
}

/** An icon's picture as a 32-bit bitmap: every Windows reads it at any size, unlike a PNG. Rows run bottom to top. */
function icoBitmap(image, size) {
  const header = Buffer.alloc(40)
  header.writeUInt32LE(40, 0)
  header.writeInt32LE(size, 4)
  header.writeInt32LE(size * 2, 8) // the picture and its mask
  header.writeUInt16LE(1, 12)
  header.writeUInt16LE(32, 14)
  const premultiplied = image.toBitmap()
  const rows = []
  const mask = Buffer.alloc(Math.ceil(size / 32) * 4 * size)
  for (let y = size - 1; y >= 0; y--) {
    const row = Buffer.from(premultiplied.subarray(y * size * 4, (y + 1) * size * 4))
    for (let x = 0; x < size; x++) {
      const alpha = row[x * 4 + 3]
      for (let c = 0; c < 3; c++) row[x * 4 + c] = alpha && Math.min(255, Math.round((row[x * 4 + c] * 255) / alpha))
      if (!alpha) mask[(size - 1 - y) * Math.ceil(size / 32) * 4 + (x >> 3)] |= 0x80 >> (x & 7)
    }
    rows.push(row)
  }
  return Buffer.concat([header, ...rows, mask])
}

function ico(imageAt) {
  const pictures = ICO_SIZES.map((size) => (size === 256 ? imageAt(size).toPNG() : icoBitmap(imageAt(size), size)))
  const directory = Buffer.alloc(6 + 16 * ICO_SIZES.length)
  directory.writeUInt16LE(1, 2)
  directory.writeUInt16LE(ICO_SIZES.length, 4)
  let offset = directory.length
  pictures.forEach((picture, i) => {
    const entry = 6 + 16 * i
    directory[entry] = directory[entry + 1] = ICO_SIZES[i] % 256 // 0 stands for 256
    directory.writeUInt16LE(1, entry + 4)
    directory.writeUInt16LE(32, entry + 6)
    directory.writeUInt32LE(picture.length, entry + 8)
    directory.writeUInt32LE(offset, entry + 12)
    offset += picture.length
  })
  return Buffer.concat([directory, ...pictures])
}

const logo = nativeImage.createFromPath(build('logo.png'))
const cropped = logo.crop(squareAround(logo))
// Scaled with premultiplied alpha, so the glow left in the logo's invisible pixels doesn't bleed into the edge.
const imageAt = (size) => cropped.resize({ width: size, height: size, quality: 'best' })
writeFileSync(build('icon.png'), imageAt(PNG_SIZE).toPNG())
writeFileSync(build('icon.ico'), ico(imageAt))
console.log('Wrote build/icon.png and build/icon.ico')
app.exit(0)
