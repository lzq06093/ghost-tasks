// UI_Scan_Test (task-list Requirements 9.6, 10.6; tasks.md 6.3, D20;
// graveyard-ghosts Requirements 5.11, 10.5, 11.1, 11.6; tasks.md 11.3;
// soul-energy-display Requirement 6.1; tasks.md 1.3;
// mobile-accessibility Requirement 4.1; tasks.md 2.2, D18;
// visual-polish Requirements 6 and 9.1; tasks.md 4.1, 6.1).
//
// Reads src/App.tsx and every file in src/ui/ except this one as raw text
// through Vite's import.meta.glob, like the storage scan, so no file-system
// API or path is needed. This file holds the forbidden names as samples; it is
// excluded from the glob and therefore never scanned itself, and the names are
// built from parts so the file would not flag itself either.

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

// Every file that holds demo-only code (tasks.md 6.3). App.tsx renders the
// demo-only DemoPill (GT-09 D18).
const demoSources = import.meta.glob<string>(
  [
    '../App.tsx',
    '../state/context.ts',
    '../state/provider.tsx',
    '../state/provider.test.ts',
    './DemoTimeControl.tsx',
    './TaskForm.tsx',
    '../App.test.ts',
    './scene-polish.test.ts',
  ],
  { query: '?raw', import: 'default', eager: true },
)

const APP_MODULE = '../App.tsx'
const TEST_DOM_MODULE = './test-dom.ts'
const DEMO_MARKER = 'DEMO-ONLY (GT-06 D1)'

// Files that exist now. New UI files are scanned too; this list only stops the
// scan from passing vacuously.
const KNOWN_PRODUCTION_MODULES = [
  './CardGhost.tsx',
  './DeleteDialog.tsx',
  './DemoTimeControl.tsx',
  './EmptyState.tsx',
  './GhostDissolve.tsx',
  './GhostFace.tsx',
  './GhostFigure.tsx',
  './GraveyardScene.tsx',
  './HeadFlame.tsx',
  './Modal.tsx',
  './SceneBackdrop.tsx',
  './OverdueAnnouncer.tsx',
  './SceneGhost.tsx',
  './StatusRow.tsx',
  './StorageNotice.tsx',
  './TaskCard.tsx',
  './TaskForm.tsx',
  './TaskList.tsx',
  './classes.ts',
  './easter-egg.ts',
  './energy-display.ts',
  './figure-geometry.ts',
  './first-run.ts',
  './flame-loop.ts',
  './flame-model.ts',
  './fog-level.ts',
  './form-logic.ts',
  './format.ts',
  './ghost-model.ts',
  './messages.ts',
  './motion.ts',
  './order.ts',
  './overdue-announcement.ts',
  './storage-notice.ts',
]

// The pure ghost modules of GT-07 (graveyard-ghosts Requirement 11.1), the
// pure energy display helper of GT-08 (soul-energy-display Requirement 6.1)
// the two Notice_Helpers of GT-09 (mobile-accessibility Requirement 4.1) and
// the Fog and First_Run helpers of GT-10 (visual-polish Requirements 6 and 9.1).
const PURE_MODULES = [
  './easter-egg.ts',
  './energy-display.ts',
  './figure-geometry.ts',
  './first-run.ts',
  './flame-model.ts',
  './fog-level.ts',
  './ghost-model.ts',
  './overdue-announcement.ts',
  './storage-notice.ts',
]

const DEMO_MODULES = [
  '../App.test.ts',
  '../App.tsx',
  '../state/context.ts',
  '../state/provider.test.ts',
  '../state/provider.tsx',
  './DemoTimeControl.tsx',
  './TaskForm.tsx',
  './scene-polish.test.ts',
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

// --- GT-07 rules (graveyard-ghosts design, "Changes to existing files") ---------

// Built from parts so the names appear only as samples in this file.
const WINDOW = ['win', 'dow'].join('')
const DOCUMENT = ['docu', 'ment'].join('')
const MATH_RANDOM = ['Math', 'random'].join('.')
const DATE_NOW = ['Date', 'now'].join('.')
const PERFORMANCE = ['perfor', 'mance'].join('')
const REQUEST_ANIMATION_FRAME = ['request', 'Animation', 'Frame'].join('')
const DESIGN_FOLDER = ['design', '/'].join('')

const PURE_FORBIDDEN_TOKENS: readonly string[] = [
  WINDOW,
  DOCUMENT,
  MATH_RANDOM,
  DATE_NOW,
  PERFORMANCE,
  REQUEST_ANIMATION_FRAME,
]

const PURE_ALLOWED_SPECIFIERS: ReadonlySet<string> = new Set(['../domain/index.ts', './format.ts'])

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * True when `token` appears as a whole name. A longer identifier that only
 * contains the name does not count; property access to the bare name, such as
 * `globalThis.<name>`, does.
 */
function containsToken(text: string, token: string): boolean {
  return new RegExp(`(?<![\\w$])${escapeRegExp(token)}(?![\\w$])`).test(text)
}

/** A pure ghost module imports only the domain barrel and ./format.ts (11.1). */
function pureImportViolations(moduleId: string, text: string): string[] {
  return importSpecifiers(text)
    .filter((specifier) => !PURE_ALLOWED_SPECIFIERS.has(specifier))
    .map((specifier) => `${moduleId}: pure module imports "${specifier}" (11.1)`)
}

/** A pure ghost module touches no browser global, clock or random source (11.1). */
function pureTokenViolations(moduleId: string, text: string): string[] {
  return PURE_FORBIDDEN_TOKENS.filter((token) => containsToken(text, token)).map(
    (token) => `${moduleId}: pure module uses "${token}" (11.1)`,
  )
}

/** Every random value in src/ui/ comes from the Seeded_Random (5.11). */
function randomViolations(moduleId: string, text: string): string[] {
  return containsToken(text, MATH_RANDOM) ? [`${moduleId}: uses ${MATH_RANDOM} (5.11)`] : []
}

/** No source or test refers to the reference folder (11.6). */
function designFolderViolations(moduleId: string, text: string): string[] {
  return text.includes(DESIGN_FOLDER) ? [`${moduleId}: refers to "${DESIGN_FOLDER}" (11.6)`] : []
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

  it('scans every pure UI module as a production file (11.1, 6.1)', () => {
    expect(productionIds).toEqual(expect.arrayContaining(PURE_MODULES))
  })

  it.each(PURE_MODULES)('%s imports only ../domain/index.ts and ./format.ts (11.1)', (moduleId) => {
    expect(pureImportViolations(moduleId, uiSources[moduleId] ?? '')).toStrictEqual([])
  })

  it.each(PURE_MODULES)('%s uses no browser global, clock or random source (11.1)', (moduleId) => {
    expect(pureTokenViolations(moduleId, uiSources[moduleId] ?? '')).toStrictEqual([])
  })

  it.each(productionIds)(`%s does not use ${MATH_RANDOM} (5.11)`, (moduleId) => {
    expect(randomViolations(moduleId, uiSources[moduleId])).toStrictEqual([])
  })

  it.each(allTextIds)(`%s does not refer to the ${DESIGN_FOLDER} folder (11.6)`, (moduleId) => {
    expect(designFolderViolations(moduleId, allText[moduleId])).toStrictEqual([])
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

  const PURE = './probe-model.ts'

  it.each([
    "import { useState } from 'react'",
    "import { useAppState } from '../state/index.ts'",
    "import type { Task } from '../domain/types.ts'",
    "import { useAnimationFrame } from './flame-loop.ts'",
    "import { PILL } from './classes.ts'",
    "export { durationText } from '../ui/format.ts'",
    "import './format.css'",
    "const m = import('./motion.ts')",
  ])('pure import rule rejects %s', (sample) => {
    const violations = pureImportViolations(PURE, sample)
    expect(violations).toHaveLength(1)
    expect(violations[0]).toContain(PURE)
  })

  it.each([
    "import { taskStatus } from '../domain/index.ts'",
    "import type { Ghost, GhostKind } from '../domain/index.ts'",
    "import { durationText } from './format.ts'",
    'export const STILL_T = 1700',
  ])('pure import rule accepts %s', (sample) => {
    expect(pureImportViolations(PURE, sample)).toStrictEqual([])
  })

  it.each([
    [`const w = ${WINDOW}.innerWidth`, WINDOW],
    [`const w = globalThis.${WINDOW}`, WINDOW],
    [`const h = ${DOCUMENT}.hidden`, DOCUMENT],
    [`const r = ${MATH_RANDOM}()`, MATH_RANDOM],
    [`const t = ${DATE_NOW}()`, DATE_NOW],
    [`const t = ${PERFORMANCE}.now()`, PERFORMANCE],
    [`${REQUEST_ANIMATION_FRAME}(tick)`, REQUEST_ANIMATION_FRAME],
  ])('pure token rule rejects %s', (sample, token) => {
    const violations = pureTokenViolations(PURE, sample)
    expect(violations).toHaveLength(1)
    expect(violations[0]).toContain(token)
  })

  it.each([
    'const r = mulberry32(seed)()',
    'const u = hash01(seed, 1, 2)',
    'export function pulseAt(seed: number, t: number): number { return t }',
    `const ${WINDOW}Ms = 3000`,
    `// ${DOCUMENT}ed in the design`,
    'const later = new Date(now + MINUTE_MS)',
  ])('pure token rule accepts %s', (sample) => {
    expect(pureTokenViolations(PURE, sample)).toStrictEqual([])
  })

  it('random rule rejects the built-in random call and accepts the Seeded_Random', () => {
    expect(randomViolations(UI, `const x = ${MATH_RANDOM}() * 10`)).toHaveLength(1)
    expect(randomViolations(UI, `const pick = ${MATH_RANDOM}`)).toHaveLength(1)
    expect(randomViolations(UI, 'const x = mulberry32(seedOf(id))() * 10')).toStrictEqual([])
    expect(randomViolations(UI, 'const x = Math.round(Math.max(1, y))')).toStrictEqual([])
  })

  it('design folder rule rejects a reference to the folder and accepts the docs file', () => {
    expect(designFolderViolations(UI, `// see ${DESIGN_FOLDER}notes.html`)).toHaveLength(1)
    expect(designFolderViolations(UI, `const url = '../${DESIGN_FOLDER}x.html'`)).toHaveLength(1)
    expect(designFolderViolations(UI, '// see docs/visual-design.md and design.md D26')).toStrictEqual([])
  })
})
