// JSON parse wrapper of the storage layer.

export type JsonParseResult = { ok: true; value: unknown } | { ok: false }

/**
 * JSON.parse inside a try. Any thrown value, including a RangeError on very
 * deep input, gives { ok: false } (D7). Never throws.
 */
export function parseJson(text: string): JsonParseResult {
  try {
    const value: unknown = JSON.parse(text)
    return { ok: true, value }
  } catch {
    return { ok: false }
  }
}
