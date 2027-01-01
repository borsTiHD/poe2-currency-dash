/** Text in a short form for links: compressed and written with characters that need no escaping. */
const FORMAT: CompressionFormat = 'deflate-raw'
/** Every byte is an argument of its own below, and browsers only take so many of them in one call. */
const CHUNK_BYTES = 0x8000

/** Whether this browser can write and read packed text. */
export function canPackText(): boolean {
  try {
    new CompressionStream(FORMAT)
    new DecompressionStream(FORMAT)
    return true
  } catch {
    return false
  }
}

/** Null when the browser cannot compress. */
export async function packText(text: string): Promise<string | null> {
  try {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream(FORMAT))
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
    let binary = ''
    for (let at = 0; at < bytes.length; at += CHUNK_BYTES) binary += String.fromCharCode(...bytes.subarray(at, at + CHUNK_BYTES))
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  } catch {
    return null
  }
}

/** Null for anything broken or longer than `maxLength`; links can come from anybody. */
export async function unpackText(packed: string, maxLength: number, format: CompressionFormat = FORMAT): Promise<string | null> {
  try {
    if (packed.length > maxLength * 2) return null
    const bytes = Uint8Array.from(atob(packed.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0))
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format)).pipeThrough(new TextDecoderStream()).getReader()
    let text = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text
      text += value
      if (text.length > maxLength) {
        await reader.cancel()
        return null
      }
    }
  } catch {
    return null
  }
}
