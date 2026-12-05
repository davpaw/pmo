import { crc32, inflateSync } from 'node:zlib'
import { MAX_SCREENSHOT_BYTES, MAX_SCREENSHOT_SIDE } from './screenshot.js'

/** Accept bounded canvas PNGs and strip ancillary metadata before Jira receives them. */
export const validateScreenshot = (input) => {
  if (input === undefined) return { ok: true }
  if (!input || input.mimeType !== 'image/png' || typeof input.data !== 'string' || input.data.length > Math.ceil(MAX_SCREENSHOT_BYTES / 3) * 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.data)) return { ok: false }
  try {
    const bytes = Buffer.from(input.data, 'base64')
    if (bytes.length < 45 || bytes.length > MAX_SCREENSHOT_BYTES || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || bytes.readUInt32BE(8) !== 13 || bytes.subarray(12, 16).toString() !== 'IHDR') return { ok: false }
    const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20)
    if (!width || !height || width > MAX_SCREENSHOT_SIDE || height > MAX_SCREENSHOT_SIDE || input.width !== width || input.height !== height || bytes[24] !== 8 || ![2, 6].includes(bytes[25]) || bytes[26] || bytes[27] || bytes[28]) return { ok: false }
    const chunks = [bytes.subarray(0, 8)], pixels = []
    let offset = 8, ended = false
    while (offset + 12 <= bytes.length) {
      const length = bytes.readUInt32BE(offset)
      const end = offset + length + 12
      if (end > bytes.length) return { ok: false }
      const type = bytes.subarray(offset + 4, offset + 8).toString()
      if (crc32(bytes.subarray(offset + 4, end - 4)) !== bytes.readUInt32BE(end - 4)) return { ok: false }
      if (type === 'IHDR' && offset !== 8) return { ok: false }
      if (['IHDR', 'IDAT', 'IEND'].includes(type)) chunks.push(bytes.subarray(offset, end))
      else if (!/^[a-z]/.test(type)) return { ok: false }
      if (type === 'IDAT') pixels.push(bytes.subarray(offset + 8, end - 4))
      offset = end
      if (type === 'IEND') { ended = length === 0; break }
    }
    if (!ended || offset !== bytes.length || !pixels.length) return { ok: false }
    const row = width * (bytes[25] === 6 ? 4 : 3) + 1
    const raw = inflateSync(Buffer.concat(pixels), { maxOutputLength: row * height })
    if (raw.length !== row * height) return { ok: false }
    for (let y = 0; y < height; y++) if (raw[y * row] > 4) return { ok: false }
    return { ok: true, bytes: Buffer.concat(chunks) }
  } catch { return { ok: false } }
}
