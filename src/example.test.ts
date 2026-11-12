import { describe, it } from 'vitest'
import fc from 'fast-check'

const reverse = (value: string): string => [...value].reverse().join('')

describe('reverse', () => {
  // Reversing a string twice should always yield the original string.
  it('is its own inverse', () => {
    fc.assert(
      fc.property(fc.string(), (value) => reverse(reverse(value)) === value),
    )
  })
})
