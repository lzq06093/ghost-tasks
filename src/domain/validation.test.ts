import { describe, expect, it } from 'vitest'
import type { NewTaskInput } from './types.ts'
import { codePointLength, normalizeText, validateTaskInput, validateTaskPatch } from './validation.ts'

const NOW = '2025-10-31T18:00:00.000+08:00'
const NOW_MINUS_1MS = '2025-10-31T17:59:59.999+08:00'
const NOW_AS_UTC = '2025-10-31T10:00:00Z' // same moment as NOW
const LATER = '2025-11-02T09:00:00+08:00'
const GHOST = '\u{1F47B}' // one astral code point, UTF-16 length 2

function input(overrides: Partial<NewTaskInput> = {}): NewTaskInput {
  return { id: 't1', title: 'Read chapter 4', subject: 'Biology', dueAt: LATER, ...overrides }
}

describe('helpers', () => {
  it('codePointLength counts an astral character as 1', () => {
    expect(codePointLength(GHOST.repeat(3))).toBe(3)
    expect(GHOST.repeat(3).length).toBe(6)
  })

  it('normalizeText trims strings and maps non-strings to an empty string', () => {
    expect(normalizeText('  Math \t\n')).toBe('Math')
    expect(normalizeText(undefined)).toBe('')
    expect(normalizeText(42)).toBe('')
  })
})

describe('validateTaskInput: title', () => {
  it.each(['', '   ', '\t\n', '\u00A0\u3000'])('gives title-empty for %j', (title) => {
    expect(validateTaskInput(input({ title }), NOW)).toEqual(['title-empty'])
  })

  it('accepts 80 code points and rejects 81', () => {
    expect(validateTaskInput(input({ title: 'a'.repeat(80) }), NOW)).toEqual([])
    expect(validateTaskInput(input({ title: 'a'.repeat(81) }), NOW)).toEqual(['title-too-long'])
  })

  it('counts astral characters as one code point each', () => {
    const ok = GHOST.repeat(80)
    const tooLong = GHOST.repeat(81)
    expect(ok.length).toBe(160)
    expect(tooLong.length).toBe(162)
    expect(validateTaskInput(input({ title: ok }), NOW)).toEqual([])
    expect(validateTaskInput(input({ title: tooLong }), NOW)).toEqual(['title-too-long'])
  })

  it('measures the length after trimming', () => {
    const padded = `   ${'a'.repeat(80)}   `
    expect(validateTaskInput(input({ title: padded }), NOW)).toEqual([])
  })
})

describe('validateTaskInput: subject', () => {
  it('accepts 40 code points and rejects 41', () => {
    expect(validateTaskInput(input({ subject: 'b'.repeat(40) }), NOW)).toEqual([])
    expect(validateTaskInput(input({ subject: 'b'.repeat(41) }), NOW)).toEqual([
      'subject-too-long',
    ])
  })

  it('counts astral characters in the subject as one code point each', () => {
    expect(validateTaskInput(input({ subject: GHOST.repeat(40) }), NOW)).toEqual([])
    expect(validateTaskInput(input({ subject: GHOST.repeat(41) }), NOW)).toEqual([
      'subject-too-long',
    ])
  })

  it('accepts a missing, empty or whitespace-only subject', () => {
    expect(validateTaskInput({ id: 't1', title: 'x', dueAt: LATER }, NOW)).toEqual([])
    expect(validateTaskInput(input({ subject: '' }), NOW)).toEqual([])
    expect(validateTaskInput(input({ subject: '   ' }), NOW)).toEqual([])
  })
})

describe('validateTaskInput: dueAt', () => {
  it.each(['', 'nonsense', '2025-10-31', '2025-10-31T18:00:00', '2025-02-30T10:00Z'])(
    'gives due-invalid for %j',
    (dueAt) => {
      expect(validateTaskInput(input({ dueAt }), NOW)).toEqual(['due-invalid'])
    },
  )

  it('gives due-in-past for now - 1 ms', () => {
    expect(validateTaskInput(input({ dueAt: NOW_MINUS_1MS }), NOW)).toEqual(['due-in-past'])
  })

  it('accepts dueAt equal to now, also with a different spelling', () => {
    expect(validateTaskInput(input({ dueAt: NOW }), NOW)).toEqual([])
    expect(validateTaskInput(input({ dueAt: NOW_AS_UTC }), NOW)).toEqual([])
  })

  it('skips due-in-past when now is invalid', () => {
    expect(validateTaskInput(input({ dueAt: NOW_MINUS_1MS }), 'not-an-instant')).toEqual([])
    expect(validateTaskInput(input({ dueAt: 'nonsense' }), 'not-an-instant')).toEqual([
      'due-invalid',
    ])
  })
})

describe('validateTaskInput: several errors', () => {
  it('reports codes in the fixed order title, subject, due', () => {
    expect(
      validateTaskInput(input({ title: ' ', subject: 'b'.repeat(41), dueAt: NOW_MINUS_1MS }), NOW),
    ).toEqual(['title-empty', 'subject-too-long', 'due-in-past'])
    expect(
      validateTaskInput(
        input({ title: 'a'.repeat(81), subject: 'b'.repeat(41), dueAt: 'nonsense' }),
        NOW,
      ),
    ).toEqual(['title-too-long', 'subject-too-long', 'due-invalid'])
  })
})

describe('validateTaskPatch', () => {
  it('returns no errors for an empty patch', () => {
    expect(validateTaskPatch({}, NOW)).toEqual([])
  })

  it('checks only the keys that are present', () => {
    expect(validateTaskPatch({ title: 'New title' }, NOW)).toEqual([])
    expect(validateTaskPatch({ subject: 'Physics' }, NOW)).toEqual([])
    expect(validateTaskPatch({ dueAt: LATER }, NOW)).toEqual([])
    expect(validateTaskPatch({ title: '  ' }, NOW)).toEqual(['title-empty'])
    expect(validateTaskPatch({ subject: 'b'.repeat(41) }, NOW)).toEqual(['subject-too-long'])
    expect(validateTaskPatch({ dueAt: NOW_MINUS_1MS }, NOW)).toEqual(['due-in-past'])
  })

  it('treats a present undefined title as empty and dueAt as invalid', () => {
    expect(validateTaskPatch({ title: undefined }, NOW)).toEqual(['title-empty'])
    expect(validateTaskPatch({ dueAt: undefined }, NOW)).toEqual(['due-invalid'])
  })

  it('accepts a present undefined subject, which clears the subject', () => {
    expect(validateTaskPatch({ subject: undefined }, NOW)).toEqual([])
  })

  it('reports several patch errors in the fixed order', () => {
    expect(
      validateTaskPatch({ dueAt: 'nonsense', subject: 'b'.repeat(41), title: '' }, NOW),
    ).toEqual(['title-empty', 'subject-too-long', 'due-invalid'])
  })

  it('skips due-in-past when now is invalid', () => {
    expect(validateTaskPatch({ dueAt: NOW_MINUS_1MS }, 'nonsense')).toEqual([])
  })
})
