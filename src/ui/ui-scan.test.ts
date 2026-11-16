// UI_Scan_Test (Requirements 9.6, 10.6; tasks.md 6.3, D20).
//
// Reads src/App.tsx and every file in src/ui/ except this one as raw text
// through Vite's import.meta.glob, like the storage scan, so no file-system
// API or path is needed. This file holds the forbidden names as samples; it is
// excluded from the glob and therefore never scanned itself.

import { describe, expect, it } from 'vitest'

const uiSources = import.meta.glob<string>(['./*.ts', './*.tsx', '!./ui-scan.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

const appSources = import.meta.glob<string>('../App.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
})

// Every file that holds demo-only code (tasks.md 6.3).
const demoSources = import.meta.glob<string>(
  [
    '../state/context.ts',
    '../state/provider.tsx',
    '../state/provider.test.ts',
    './DemoTimeControl.tsx',
    './TaskForm.tsx',
    '../App.test.ts',
  ],
  { query: '?raw', import: 'default', eager: true },
)

const APP_MODULE = '../App.tsx'
const TEST_DOM_MODULE = './test-dom.ts'
const DEMO_MARKER = 'DEMO-ONLY (GT-06 D1)'

// Files that exist now. New UI files are scanned too; this list only stops the
// scan from passing vacuously.
const KNOWN_PRODUCTION_MODULES = [
  './DeleteDialog.tsx',
  './DemoTimeControl.tsx',
  './Modal.tsx',
  './TaskCard.tsx',
  './TaskForm.tsx',
  './TaskList.tsx',
  './classes.ts',
  './form-logic.ts',
  './format.ts',
  './messages.ts',
  './order.ts',
]

const DEMO_MODULES = [
  '../App.test.ts',
  '../state/context.ts',
  '../state/provider.test.ts',
  '../state/provider.tsx',
  './DemoTimeControl.tsx',
  './TaskForm.tsx',
]

function isTestModule(moduleId: string): boolean {
  return /\.test\.tsx?$/.test(moduleId)
}

/** Production files: not a test, and not the test-only dialog polyfill (D20). */
function isProductionModule(moduleId: string): boolean {
  return !isTestModule(moduleId) && moduleId !== TEST_DOM_MODULE
}

// --- Import rules (structure.md, tasks.md plan-wide rules) -------------------

// Static imports and re-exports (`from '...'`), side-effect imports
// (`import '...'`) and dynamic imports (`import('...')`), as in the storage scan.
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

const TEST_ONLY_FILE = /(^|\/)(test-dom|test-support)\.ts$/
const SIBLING = /^\.\/[A-Za-z0-9-]+\.tsx?$/
const APP_UI_IMPORT = /^\.\/ui\/[A-Za-z0-9-]+\.tsx$/

/** A src/ui/ production file: react, the two barrels, or a non-test sibling. */
function isAllowedUiSpecifier(specifier: string): boolean {
  if (specifier === 'react' || specifier === '../state/index.ts' || specifier === '../domain/index.ts') {
    return true
  }
  return SIBLING.test(specifier) && !isTestModule(specifier) && !TEST_ONLY_FILE.test(specifier)
}

/** src/App.tsx: react, the two barrels, ./ui/classes.ts and ./ui/<Component>.tsx. */
function isAllowedAppSpecifier(specifier: string): boolean {
  if (
    specifier === 'react' ||
    specifier === './state/index.ts' ||
    specifier === './domain/index.ts' ||
    specifier === './ui/classes.ts'
  ) {
    return true
  }
  return APP_UI_IMPORT.test(specifier)
}

function importViolations(moduleId: string, text: string): string[] {
  const allowed = moduleId === APP_MODULE ? isAllowedAppSpecifier : isAllowedUiSpecifier
  return importSpecifiers(text)
    .filter((specifier) => !allowed(specifier))
    .map((specifier) => `${moduleId}: import specifier "${specifier}" is not allowed`)
}

/** No production file may import the test-only helpers (D20). */
function testHelperImportViolations(moduleId: string, text: string): string[] {
  return importSpecifiers(text)
    .filter((specifier) => TEST_ONLY_FILE.test(specifier))
    .map((specifier) => `${moduleId}: production file imports test-only "${specifier}"`)
}

// --- Text rules -----------------------------------------------------------------

// Built from parts so the name appears only as a sample in this file.
const INNER_HTML_PROP = ['dangerously', 'Set', 'Inner', 'HTML'].join('')

function innerHtmlViolations(moduleId: string, text: string): string[] {
  return text.includes(INNER_HTML_PROP) ? [`${moduleId}: contains ${INNER_HTML_PROP} (10.6)`] : []
}

function markerViolations(moduleId: string, text: string): string[] {
  return text.includes(DEMO_MARKER) ? [] : [`${moduleId}: missing marker "${DEMO_MARKER}" (9.6)`]
}

// --- Scan -------------------------------------------------------------------------

const uiIds = Object.keys(uiSources).sort()
const productionIds = uiIds.filter(isProductionModule)
const scannedProduction: Record<string, string> = { ...appSources }
for (const id of productionIds) {
  scannedProduction[id] = uiSources[id]
}
const productionWithApp = Object.keys(scannedProduction).sort()
const allTextIds = [...uiIds, APP_MODULE].sort()
const allText: Record<string, string> = { ...uiSources, ...appSources }

describe('UI_Scan_Test', () => {
  it('scans App.tsx and every known UI production file, so it cannot pass vacuously', () => {
    expect(Object.keys(appSources)).toStrictEqual([APP_MODULE])
    expect(productionIds).toEqual(expect.arrayContaining(KNOWN_PRODUCTION_MODULES))
    expect(uiIds).toContain(TEST_DOM_MODULE)
    expect(productionIds).not.toContain(TEST_DOM_MODULE)
  })

  it('reads every demo-only file', () => {
    expect(Object.keys(demoSources).sort()).toStrictEqual([...DEMO_MODULES].sort())
  })

  it.each(productionWithApp)('%s imports only allowed modules', (moduleId) => {
    expect(importViolations(moduleId, scannedProduction[moduleId])).toStrictEqual([])
  })

  it.each(productionWithApp)('%s imports neither test-dom.ts nor test-support.ts (D20)', (moduleId) => {
    expect(testHelperImportViolations(moduleId, scannedProduction[moduleId])).toStrictEqual([])
  })

  it.each(allTextIds)('%s renders no raw HTML (10.6)', (moduleId) => {
    expect(innerHtmlViolations(moduleId, allText[moduleId])).toStrictEqual([])
  })

  it.each(DEMO_MODULES)('%s carries the demo-only marker (9.6)', (moduleId) => {
    expect(markerViolations(moduleId, demoSources[moduleId] ?? '')).toStrictEqual([])
  })
})

// --- Detector self-checks ----------------------------------------------------------
//
// Each rule function must report a violation for a sample that breaks it and
// none for a sample that follows it, so a broken detector cannot let the scan
// above pass.

describe('UI_Scan_Test detectors', () => {
  const UI = './Probe.tsx'

  it.each([
    "import { load } from '../storage/index.ts'",
    "import { appReducer } from '../state/reducer.ts'",
    "import type { Task } from '../domain/types.ts'",
    "import { createRoot } from 'react-dom/client'",
    "import { mount } from '../state/test-support.ts'",
    "import { typeInto } from './test-dom.ts'",
    "import { x } from './format.test.ts'",
    "export { y } from '../ui/format.ts'",
    "import './side-effect/deep.ts'",
    "const m = import('lodash')",
    "import fc from 'fast-check'",
  ])('UI import rule rejects %s', (sample) => {
    const violations = importViolations(UI, sample)
    expect(violations).toHaveLength(1)
    expect(violations[0]).toContain(UI)
  })

  it.each([
    "import { useState } from 'react'",
    "import type { JSX } from 'react'",
    "import { useAppState } from '../state/index.ts'",
    "import type { Task } from '../domain/index.ts'",
    "import { PILL } from './classes.ts'",
    "import { Modal } from './Modal.tsx'",
  ])('UI import rule accepts %s', (sample) => {
    expect(importViolations(UI, sample)).toStrictEqual([])
  })

  it.each([
    "import { x } from './ui/test-dom.ts'",
    "import { mount } from './state/test-support.ts'",
    "import { groupTasks } from './ui/order.ts'",
    "import { appReducer } from './state/reducer.ts'",
    "import { load } from './storage/index.ts'",
    "import { x } from './ui/deep/Thing.tsx'",
    "import { createRoot } from 'react-dom/client'",
  ])('App import rule rejects %s', (sample) => {
    const violations = importViolations(APP_MODULE, sample)
    expect(violations).toHaveLength(1)
    expect(violations[0]).toContain(APP_MODULE)
  })

  it.each([
    "import { useRef } from 'react'",
    "import type { TaskId } from './domain/index.ts'",
    "import { useAppState } from './state/index.ts'",
    "import { ADD_BUTTON } from './ui/classes.ts'",
    "import { TaskList } from './ui/TaskList.tsx'",
  ])('App import rule accepts %s', (sample) => {
    expect(importViolations(APP_MODULE, sample)).toStrictEqual([])
  })

  it.each([
    "import { typeInto } from './test-dom.ts'",
    "import { mount } from '../state/test-support.ts'",
    "import { buttonNamed } from './ui/test-dom.ts'",
  ])('test-helper rule rejects %s', (sample) => {
    expect(testHelperImportViolations(UI, sample)).toHaveLength(1)
  })

  it('test-helper rule accepts a normal sibling import', () => {
    expect(testHelperImportViolations(UI, "import { PILL } from './classes.ts'")).toStrictEqual([])
  })

  it('raw HTML rule rejects the prop and accepts plain text children', () => {
    const bad = `<p ${INNER_HTML_PROP}={{ __html: title }} />`
    expect(innerHtmlViolations(UI, bad)).toHaveLength(1)
    expect(innerHtmlViolations(UI, '<p>{title}</p>')).toStrictEqual([])
  })

  it('marker rule rejects a file without the marker and accepts one with it', () => {
    expect(markerViolations(UI, '// DEMO-ONLY (GT-06)')).toHaveLength(1)
    expect(markerViolations(UI, `// ${DEMO_MARKER}: demo checkbox`)).toStrictEqual([])
  })

  it('production filter excludes tests and the dialog polyfill', () => {
    expect(isProductionModule('./TaskForm.tsx')).toBe(true)
    expect(isProductionModule('./format.test.ts')).toBe(false)
    expect(isProductionModule('./order.property.test.ts')).toBe(false)
    expect(isProductionModule(TEST_DOM_MODULE)).toBe(false)
  })
})
