// Page identity unit tests (visual-polish Requirements 4.1 to 4.4, 9.3;
// design "Testing Strategy" and D35).
//
// Reads index.html and public/favicon.svg as raw text through Vite's
// import.meta.glob, like the source scans, so no file-system API or path is
// needed, and parses both with DOMParser.

import { describe, expect, it } from 'vitest'

const pageSources = import.meta.glob<string>(['../index.html', '../public/favicon.svg'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

const SVG_NS = 'http://www.w3.org/2000/svg'
const XLINK_NS = 'http://www.w3.org/1999/xlink'
const SVG_NS_DECLARATION = `xmlns="${SVG_NS}"`

/** Elements the favicon must not contain (4.4), as lower-case local names. */
const FORBIDDEN_ELEMENTS = ['image', 'script', 'foreignobject', 'style', 'a', 'use']

/** A `url(...)` value may only point at a fragment inside the file (4.4). */
const LOCAL_URL = /^url\(#[\w-]+\)$/

function source(key: string): string {
  const text = pageSources[key]
  if (text === undefined) throw new Error(`${key} was not loaded`)
  return text
}

const indexHtml = source('../index.html')
const faviconSvg = source('../public/favicon.svg')

const page = new DOMParser().parseFromString(indexHtml, 'text/html')
const icon = new DOMParser().parseFromString(faviconSvg, 'image/svg+xml')

function iconElements(): Element[] {
  return Array.from(icon.getElementsByTagName('*'))
}

function iconById(id: string): Element {
  const found = iconElements().find((element) => element.getAttribute('id') === id)
  if (found === undefined) throw new Error(`no #${id} in the favicon`)
  return found
}

/** Every [element, attribute] pair of the favicon. */
function iconAttributes(): Array<readonly [Element, Attr]> {
  return iconElements().flatMap((element) =>
    Array.from(element.attributes).map((attribute) => [element, attribute] as const),
  )
}

/** Number of non-overlapping occurrences of `needle` in `text`. */
function occurrences(text: string, needle: string): number {
  return text.split(needle).length - 1
}

describe('index.html (4.1, 4.2)', () => {
  it('has the document title "Ghost Tasks" (4.1)', () => {
    expect(page.title).toBe('Ghost Tasks')
  })

  it('declares one theme-color meta tag with #171230 (4.2)', () => {
    const metas = page.querySelectorAll('meta[name="theme-color"]')
    expect(metas).toHaveLength(1)
    expect(metas[0].getAttribute('content')).toBe('#171230')
  })
})

describe('public/favicon.svg (4.3, 4.4)', () => {
  it('parses as SVG with a 64 x 64 viewBox on an SVG-namespace root (4.3)', () => {
    expect(icon.getElementsByTagName('parsererror')).toHaveLength(0)
    const root = icon.documentElement
    expect(root.namespaceURI).toBe(SVG_NS)
    expect(root.localName).toBe('svg')
    expect(root.getAttribute('viewBox')).toBe('0 0 64 64')
  })

  it('has the Wisp Main_Colours as the #wisp-main stops, in order (4.3)', () => {
    const gradient = iconById('wisp-main')
    const stops = Array.from(gradient.getElementsByTagNameNS(SVG_NS, 'stop'))
    // Hex case carries no meaning, so the colours are compared in upper case.
    const colours = stops.map((stop) => (stop.getAttribute('stop-color') ?? '').toUpperCase())
    expect(colours).toStrictEqual(['#B6FFD0', '#6FE8E0', '#3C9CF2'])
  })

  it('fills path#body with the Wisp gradient and draws two eyes (4.3)', () => {
    const body = iconById('body')
    expect(body.namespaceURI).toBe(SVG_NS)
    expect(body.localName).toBe('path')
    expect(body.getAttribute('fill')).toBe('url(#wisp-main)')
    expect(iconById('eye-left').namespaceURI).toBe(SVG_NS)
    expect(iconById('eye-right').namespaceURI).toBe(SVG_NS)
  })

  it('contains no image, script, foreignObject, style, a or use element (4.4)', () => {
    const names = iconElements().map((element) => element.localName.toLowerCase())
    for (const forbidden of FORBIDDEN_ELEMENTS) {
      expect(names, `<${forbidden}> found`).not.toContain(forbidden)
    }
  })

  it('has no href or xlink:href attribute (4.4)', () => {
    const hrefs = iconAttributes()
      .filter(([, attribute]) => attribute.localName.toLowerCase() === 'href')
      .map(([element, attribute]) => `${element.localName} ${attribute.name}`)
    expect(hrefs).toStrictEqual([])
    for (const element of iconElements()) {
      expect(element.getAttributeNS(XLINK_NS, 'href')).toBeNull()
    }
  })

  it('uses url() only for fragments inside the file (4.4)', () => {
    const values = iconAttributes()
      .map(([, attribute]) => attribute.value)
      .filter((value) => value.includes('url('))
    // At least the body fill, so the check is not vacuous.
    expect(values.length).toBeGreaterThan(0)
    for (const value of values) {
      expect(value).toMatch(LOCAL_URL)
    }
  })

  it('mentions http exactly once, in the SVG namespace declaration (4.4)', () => {
    expect(occurrences(faviconSvg, 'http')).toBe(1)
    expect(occurrences(faviconSvg, SVG_NS_DECLARATION)).toBe(1)
    expect(faviconSvg.indexOf('http')).toBe(
      faviconSvg.indexOf(SVG_NS_DECLARATION) + 'xmlns="'.length,
    )
  })
})
