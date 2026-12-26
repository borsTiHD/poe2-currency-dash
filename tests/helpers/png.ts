import { inflateSync } from 'node:zlib'

/** Minimal decoder for 8 bit RGB/RGBA screenshots without interlacing. */
export function decodePng(file: Buffer): { width: number, height: number, data: Uint8ClampedArray } {
  let [width, height, channels] = [0, 0, 4]
  const parts: Buffer[] = []
  for (let at = 8; at < file.length;) {
    const length = file.readUInt32BE(at)
    const type = file.toString('latin1', at + 4, at + 8)
    const body = file.subarray(at + 8, at + 8 + length)
    if (type === 'IHDR') {
      width = body.readUInt32BE(0)
      height = body.readUInt32BE(4)
      if (body[8] !== 8 || (body[9] !== 2 && body[9] !== 6) || body[12] !== 0) throw new Error('Unsupported PNG format')
      channels = body[9] === 6 ? 4 : 3
    } else if (type === 'IDAT') {
      parts.push(body)
    }
    at += 12 + length
  }
  const raw = inflateSync(Buffer.concat(parts))
  const stride = width * channels
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  let previous = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const offset = y * (stride + 1)
    const filter = raw[offset]
    const line = new Uint8Array(stride)
    for (let i = 0; i < stride; i++) {
      const left = line[i - channels] ?? 0
      const up = previous[i]!
      const corner = previous[i - channels] ?? 0
      let guess = 0
      if (filter === 1) guess = left
      else if (filter === 2) guess = up
      else if (filter === 3) guess = (left + up) >> 1
      else if (filter === 4) {
        const estimate = left + up - corner
        const [a, b, c] = [Math.abs(estimate - left), Math.abs(estimate - up), Math.abs(estimate - corner)]
        guess = a <= b && a <= c ? left : b <= c ? up : corner
      }
      line[i] = raw[offset + 1 + i]! + guess
    }
    for (let x = 0; x < width; x++) {
      for (let channel = 0; channel < 3; channel++) data[(y * width + x) * 4 + channel] = line[x * channels + channel]!
    }
    previous = line
  }
  return { width, height, data }
}
