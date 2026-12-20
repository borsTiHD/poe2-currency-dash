import { describe, expect, it } from 'vitest'
import { formatBytes } from '~/utils/bytes'

describe('formatBytes', () => {
  it('scales by 1024 and limits decimals', () => {
    expect(formatBytes(0, 'en')).toBe('0 byte')
    expect(formatBytes(512, 'en')).toBe('512 byte')
    expect(formatBytes(1536, 'en')).toBe('1.5 kB')
    expect(formatBytes(48_234_496, 'en')).toBe('46 MB')
    expect(formatBytes(150 * 1024 ** 3, 'en')).toBe('150 GB')
    expect(formatBytes(1536, 'de')).toBe('1,5 kB')
  })

  it('treats invalid values as zero', () => {
    expect(formatBytes(Number.NaN, 'en')).toBe('0 byte')
    expect(formatBytes(-5, 'en')).toBe('0 byte')
  })
})
