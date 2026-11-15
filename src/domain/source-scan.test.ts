// Source_Scan_Test (Requirements 12.2, 12.4, 12.5 proxy, 13.3).
//
// Reads every file in src/domain/ except *.test.ts (D14) as raw text through
// Vite's import.meta.glob (DD8), so no file-system API or path is needed.
// This file contains the forbidden names as patterns; it ends in .test.ts and
// is therefore not scanned itself.

import { describe, expect, it } from 'vitest'

const sources = import.meta.glob<string>(['./*.ts', '!./*.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

const TEST_SUPPORT_MODULE = './test-arbitraries.ts'

const EXPECTED_MODULES = [
  './calendar.ts',
  './constants.ts',
  './energy.ts',
  './history.ts',
  './index.ts',
  './instant.ts',
  './settlement.ts',
  './state.ts',
  './status.ts',
  './streak.ts',
  './tasks.ts',
  TEST_SUPPORT_MODULE,
  './types.ts',
  './validation.ts',
]

interface ForbiddenPattern {
  readonly label: string
  readonly test: (text: string) => boolean
}

function substring(needle: string): ForbiddenPattern {
  return { label: needle, test: (text) => text.includes(needle) }
}

// Case-sensitive checks (12.2). The regex catches `new Date()` and `new Date`
// without parentheses but allows `new Date(x)` with an argument.
const FORBIDDEN: readonly ForbiddenPattern[] = [
  substring('Date.now('),
  {
    label: 'new Date without argument',
    test: (text) => /\bnew\s+Date\b(?!\s*\(\s*[^\s)])/.test(text),
  },
  substring('localStorage'),
  substring('window'),
  substring('document'),
  substring('Math.random'),
]

const PRINTABLE_ASCII = /^[\t\n\r\x20-\x7E]*$/

// Static imports and re-exports (`from '...'`), side-effect imports
// (`import '...'`) and dynamic imports (`import('...')`).
const SPECIFIER_PATTERNS: readonly RegExp[] = [
  /\bfrom\s*['"]([^'"]*)['"]/g,
  /\bimport\s*['"]([^'"]*)['"]/g,
  /\bimport\s*\(\s*['"]([^'"]*)['"]/g,
]

function importSpecifiers(text: string): string[] {
  const found: string[] = []
  for (const pattern of SPECIFIER_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      found.push(match[1])
    }
  }
  return found
}

function isAllowedSpecifier(moduleId: string, specifier: string): boolean {
  if (moduleId === TEST_SUPPORT_MODULE && specifier === 'fast-check') {
    return true
  }
  return specifier.startsWith('./') && !specifier.includes('..')
}

const moduleIds = Object.keys(sources).sort()

describe('Source_Scan_Test', () => {
  it('scans exactly the expected modules, so it cannot pass vacuously', () => {
    expect(moduleIds).toStrictEqual([...EXPECTED_MODULES].sort())
  })

  it.each(moduleIds)('%s contains no forbidden name (12.2)', (moduleId) => {
    const text = sources[moduleId]
    const violations = FORBIDDEN.filter((p) => p.test(text)).map(
      (p) => `${moduleId}: forbidden pattern "${p.label}"`,
    )
    expect(violations).toStrictEqual([])
  })

  it.each(moduleIds)('%s imports only from src/domain/ (12.4)', (moduleId) => {
    const violations = importSpecifiers(sources[moduleId])
      .filter((specifier) => !isAllowedSpecifier(moduleId, specifier))
      .map((specifier) => `${moduleId}: import specifier "${specifier}" is outside src/domain/`)
    expect(violations).toStrictEqual([])
  })

  it.each(moduleIds)('%s is printable ASCII only (12.5 proxy)', (moduleId) => {
    const text = sources[moduleId]
    const violations: string[] = []
    if (!PRINTABLE_ASCII.test(text)) {
      const offending = [...text].find((ch) => !PRINTABLE_ASCII.test(ch)) ?? ''
      const code = offending.codePointAt(0)?.toString(16).toUpperCase() ?? '?'
      violations.push(`${moduleId}: non-printable-ASCII character U+${code}`)
    }
    expect(violations).toStrictEqual([])
  })
})
