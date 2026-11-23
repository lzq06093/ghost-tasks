// Storage_Scan_Test (Requirements 9.1 to 9.6, D13, D26).
//
// Reads every file in src/storage/ except this one as raw text through Vite's
// import.meta.glob, like the domain Source_Scan_Test, so no file-system API or
// path is needed. This file holds the forbidden names as patterns and samples;
// it is excluded from the glob and therefore never scanned itself.

import { describe, expect, it } from 'vitest'

const sources = import.meta.glob<string>(['./*.ts', '!./storage-scan.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

const BROWSER_MODULE = './browser-storage.ts'

const EXPECTED_NON_TEST_MODULES = [
  BROWSER_MODULE,
  './fake-storage.ts',
  './fog-hint.ts',
  './index.ts',
  './json.ts',
  './keys.ts',
  './load.ts',
  './save.ts',
  './types.ts',
  './validate.ts',
]

const EXPECTED_TEST_MODULES = [
  './browser-storage.test.ts',
  './fog-hint.test.ts',
  './load.test.ts',
  './save.test.ts',
  './storage.property.test.ts',
  './validate.test.ts',
]

function isTestModule(moduleId: string): boolean {
  return moduleId.endsWith('.test.ts')
}

// --- Import rules (9.1, 9.2) ----------------------------------------------

// Static imports and re-exports (`from '...'`), side-effect imports
// (`import '...'`) and dynamic imports (`import('...')`), as in the domain scan.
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

const DOMAIN_BARREL = '../domain/index.ts'
const TEST_ONLY_SPECIFIERS: ReadonlySet<string> = new Set([
  '../domain/test-arbitraries.ts',
  'vitest',
  'fast-check',
])

/** 9.1: the Domain_Barrel, or a `./` specifier without `..`. */
function isAllowedNonTestSpecifier(specifier: string): boolean {
  if (specifier === DOMAIN_BARREL) {
    return true
  }
  return specifier.startsWith('./') && !specifier.includes('..')
}

/** 9.2: everything 9.1 allows, plus the test-only specifiers. */
function isAllowedTestSpecifier(specifier: string): boolean {
  return isAllowedNonTestSpecifier(specifier) || TEST_ONLY_SPECIFIERS.has(specifier)
}

function importViolations(moduleId: string, text: string): string[] {
  const testModule = isTestModule(moduleId)
  const allowed = testModule ? isAllowedTestSpecifier : isAllowedNonTestSpecifier
  const rule = testModule ? '9.2' : '9.1'
  return importSpecifiers(text)
    .filter((specifier) => !allowed(specifier))
    .map((specifier) => `${moduleId}: import specifier "${specifier}" is not allowed (${rule})`)
}

// --- Name rules for non-test files (9.3, 9.4) -------------------------------

interface ForbiddenPattern {
  readonly label: string
  readonly rule: string
  readonly test: (text: string) => boolean
}

function substring(needle: string, rule: string): ForbiddenPattern {
  return { label: needle, rule, test: (text) => text.includes(needle) }
}

// 9.3: allowed only in the module that defines browserStorage (case-sensitive).
const BROWSER_ONLY: readonly ForbiddenPattern[] = [
  substring('localStorage', '9.3'),
  substring('window', '9.3'),
]

// 9.4: forbidden in every non-test file (case-sensitive). The regex catches
// `new Date()` and `new Date` without parentheses but allows `new Date(x)`.
const FORBIDDEN_EVERYWHERE: readonly ForbiddenPattern[] = [
  substring('document', '9.4'),
  substring('Date.now(', '9.4'),
  {
    label: 'new Date without argument',
    rule: '9.4',
    test: (text) => /\bnew\s+Date\b(?!\s*\(\s*[^\s)])/.test(text),
  },
  substring('Math.random', '9.4'),
]

function nameViolations(moduleId: string, text: string): string[] {
  const patterns =
    moduleId === BROWSER_MODULE ? FORBIDDEN_EVERYWHERE : [...BROWSER_ONLY, ...FORBIDDEN_EVERYWHERE]
  return patterns
    .filter((p) => p.test(text))
    .map((p) => `${moduleId}: forbidden name "${p.label}" (${p.rule})`)
}

// --- Printable ASCII for non-test files (9.6 proxy) ---------------------------

const PRINTABLE_ASCII = /^[\t\n\r\x20-\x7E]*$/

function asciiViolations(moduleId: string, text: string): string[] {
  if (PRINTABLE_ASCII.test(text)) {
    return []
  }
  const offending = [...text].find((ch) => !PRINTABLE_ASCII.test(ch)) ?? ''
  const code = offending.codePointAt(0)?.toString(16).toUpperCase() ?? '?'
  return [`${moduleId}: non-printable-ASCII character U+${code} (9.6)`]
}

// --- Scan ---------------------------------------------------------------------

const moduleIds = Object.keys(sources).sort()
const nonTestIds = moduleIds.filter((id) => !isTestModule(id))
const testIds = moduleIds.filter(isTestModule)

describe('Storage_Scan_Test', () => {
  it('scans exactly the expected non-test modules, so it cannot pass vacuously', () => {
    expect(nonTestIds).toStrictEqual([...EXPECTED_NON_TEST_MODULES].sort())
  })

  it('scans exactly the expected test modules, so it cannot pass vacuously', () => {
    expect(testIds).toStrictEqual([...EXPECTED_TEST_MODULES].sort())
  })

  it.each(nonTestIds)('%s imports only from src/storage/ and the Domain_Barrel (9.1)', (moduleId) => {
    expect(importViolations(moduleId, sources[moduleId])).toStrictEqual([])
  })

  it.each(testIds)('%s imports only allowed test modules (9.2)', (moduleId) => {
    expect(importViolations(moduleId, sources[moduleId])).toStrictEqual([])
  })

  it.each(nonTestIds)('%s contains no forbidden name (9.3, 9.4)', (moduleId) => {
    expect(nameViolations(moduleId, sources[moduleId])).toStrictEqual([])
  })

  it.each(nonTestIds)('%s is printable ASCII only (9.6 proxy)', (moduleId) => {
    expect(asciiViolations(moduleId, sources[moduleId])).toStrictEqual([])
  })
})

// --- Detector self-checks (9.5) -------------------------------------------------
//
// Each rule function must report a violation for a sample that breaks it and
// none for a sample that follows it, so a broken detector cannot let the scan
// above pass.

describe('Storage_Scan_Test detectors (9.5)', () => {
  const NON_TEST = './probe.ts'
  const TEST = './probe.test.ts'

  it.each([
    "import { x } from '../state/index.ts'",
    "export { y } from '../domain/types.ts'",
    "import '../ui/side-effect.ts'",
    "const m = import('../storage/../domain/index.ts')",
    "import fc from 'fast-check'",
    "import { it } from 'vitest'",
    "import { arbInstant } from '../domain/test-arbitraries.ts'",
  ])('non-test import rule rejects %s', (sample) => {
    expect(importViolations(NON_TEST, sample)).toHaveLength(1)
    expect(importViolations(NON_TEST, sample)[0]).toContain(NON_TEST)
    expect(importViolations(NON_TEST, sample)[0]).toContain('(9.1)')
  })

  it.each([
    "import { load } from './load.ts'",
    "import type { AppState } from '../domain/index.ts'",
    "export { save } from './save.ts'",
  ])('non-test import rule accepts %s', (sample) => {
    expect(importViolations(NON_TEST, sample)).toStrictEqual([])
  })

  it.each([
    "import { x } from '../state/index.ts'",
    "import { y } from '../domain/types.ts'",
    "import _ from 'lodash'",
  ])('test import rule rejects %s', (sample) => {
    const violations = importViolations(TEST, sample)
    expect(violations).toHaveLength(1)
    expect(violations[0]).toContain(TEST)
    expect(violations[0]).toContain('(9.2)')
  })

  it.each([
    "import { load } from './load.ts'",
    "import { arbInstant } from '../domain/test-arbitraries.ts'",
    "import { describe } from 'vitest'",
    "import fc from 'fast-check'",
    "import { createInitialState } from '../domain/index.ts'",
  ])('test import rule accepts %s', (sample) => {
    expect(importViolations(TEST, sample)).toStrictEqual([])
  })

  it.each([
    ['const s = window.localStorage', ['localStorage', 'window']],
    ['const w = window', ['window']],
    ['const d = document.title', ['document']],
    ['const t = Date.now()', ['Date.now(']],
    ['const t = new Date()', ['new Date without argument']],
    ['const t = new Date', ['new Date without argument']],
    ['const t = new Date(  )', ['new Date without argument']],
    ['const r = Math.random()', ['Math.random']],
  ] as const)('name rule rejects %s', (sample, labels) => {
    const violations = nameViolations(NON_TEST, sample)
    expect(violations).toHaveLength(labels.length)
    for (const label of labels) {
      expect(violations.some((v) => v.startsWith(`${NON_TEST}: `) && v.includes(`"${label}"`))).toBe(
        true,
      )
    }
  })

  it.each([
    'const t = new Date(ms)',
    'const t = new Date( ms )',
    "import { load } from './load.ts'",
    'const n = Number.isSafeInteger(x)',
  ])('name rule accepts %s', (sample) => {
    expect(nameViolations(NON_TEST, sample)).toStrictEqual([])
  })

  it('name rule allows the browser names only in the browserStorage module', () => {
    const sample = 'const s = window.localStorage'
    expect(nameViolations(BROWSER_MODULE, sample)).toStrictEqual([])
    expect(nameViolations(BROWSER_MODULE, 'const t = new Date()')).toHaveLength(1)
  })

  it('ASCII rule rejects a non-ASCII character and names its code point', () => {
    const sample = `const s = '${String.fromCodePoint(0xe9)}'`
    expect(asciiViolations(NON_TEST, sample)).toStrictEqual([
      `${NON_TEST}: non-printable-ASCII character U+E9 (9.6)`,
    ])
  })

  it('ASCII rule accepts printable ASCII with tabs and line breaks', () => {
    expect(asciiViolations(NON_TEST, 'const a = 1\r\n\tconst b = "~"\n')).toStrictEqual([])
  })
})
