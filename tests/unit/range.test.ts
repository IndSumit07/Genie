import { describe, expect, it } from 'vitest'
import { parseByteRange } from '../../src/shared/range'
describe('large-file media ranges', () => {
  it('uses the full response when no range is requested', () => expect(parseByteRange(null, 1000)).toBeNull())
  it('supports bounded and open-ended byte ranges', () => { expect(parseByteRange('bytes=0-1023', 5000)).toEqual({ start: 0, end: 1023 }); expect(parseByteRange('bytes=4000-', 5000)).toEqual({ start: 4000, end: 4999 }) })
  it('supports suffix ranges and clips end positions', () => { expect(parseByteRange('bytes=-500', 1000)).toEqual({ start: 500, end: 999 }); expect(parseByteRange('bytes=900-2000', 1000)).toEqual({ start: 900, end: 999 }); expect(parseByteRange('bytes=-5000', 1000)).toEqual({ start: 0, end: 999 }) })
  it('rejects malformed, multiple, reversed, zero suffix, and out-of-bounds ranges', () => { for (const range of ['bytes=', 'bytes=-', 'bytes=2-1', 'bytes=1000-', 'bytes=-0', 'bytes=0-1,3-4', 'bytes=abc-1']) expect(() => parseByteRange(range, 1000)).toThrow() })
  it('rejects a range on an empty file and unsafe integers', () => { expect(() => parseByteRange('bytes=0-', 0)).toThrow(); expect(() => parseByteRange('bytes=9007199254740993-', 1000)).toThrow() })
})
