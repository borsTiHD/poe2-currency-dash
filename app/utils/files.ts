/** File chosen in an `<input type="file">`; the field is emptied, so the same file can be chosen again. */
export function takeFile(event: Event): File | null {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  input.value = ''
  return file
}

/** Content of a text file; `null` when it is larger than allowed or cannot be read. */
export async function readTextFile(file: Blob, { maxBytes }: { maxBytes: number }): Promise<string | null> {
  if (file.size > maxBytes) return null
  try {
    return await file.text()
  } catch {
    return null
  }
}

/** Saves text as a file of the browser's downloads. */
export function downloadTextFile(name: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}
