import * as fc from 'fast-check'
import { describe, it, expect } from 'vitest'
import type { TaskId } from '../domain/index.ts'
import { NUM_RUNS } from '../domain/test-arbitraries.ts'
import { overdueAnnouncementText } from './overdue-announcement.ts'

/**
 * Task ids: mostly from a small pool (`task-0` .. `task-29`), so the previous
 * and the current Overdue_Set often share ids, sometimes any string.
 * Uniqueness comes from fc.uniqueArray in arbIdEntries.
 */
const arbTaskId: fc.Arbitrary<TaskId> = fc.oneof(
  { arbitrary: fc.nat({ max: 29 }).map((n) => `task-${String(n)}`), weight: 3 },
  { arbitrary: fc.string(), weight: 1 },
)

/** Titles: any string, plus fixed samples with markup and quotes. */
const arbTitle: fc.Arbitrary<string> = fc.oneof(
  { arbitrary: fc.string(), weight: 4 },
  {
    arbitrary: fc.constantFrom('<b>x</b>', '"Essay" draft', "Lab's report", '<img src=x onerror="1">'),
    weight: 1,
  },
)

/** One task id, its title, and whether it is in the previous set and in the current map. */
interface IdEntry {
  readonly id: TaskId
  readonly title: string
  readonly inPrevious: boolean
  readonly inCurrent: boolean
}

/** Up to 12 entries with distinct ids, each placed freely. */
const arbIdEntries: fc.Arbitrary<IdEntry[]> = fc.uniqueArray(
  fc.record({ id: arbTaskId, title: arbTitle, inPrevious: fc.boolean(), inCurrent: fc.boolean() }),
  { selector: (entry) => entry.id, maxLength: 12 },
)

/** The two inputs of overdueAnnouncementText. */
interface OverdueSets {
  readonly previous: ReadonlySet<TaskId>
  readonly current: ReadonlyMap<TaskId, string>
}

function toSets(entries: readonly IdEntry[]): OverdueSets {
  const previous = new Set<TaskId>()
  const current = new Map<TaskId, string>()
  for (const entry of entries) {
    if (entry.inPrevious) previous.add(entry.id)
    if (entry.inCurrent) current.set(entry.id, entry.title)
  }
  return { previous, current }
}

/**
 * Inputs for Property 1. In half of the cases every current id is also put into
 * the previous set (nothing new: an unchanged set, only removals, or both
 * empty); in the rest each id is placed freely, so some ids are usually new.
 */
const arbSilenceCase: fc.Arbitrary<OverdueSets> = fc
  .tuple(arbIdEntries, fc.boolean())
  .map(([entries, nothingNew]) =>
    toSets(
      nothingNew
        ? entries.map((entry) => (entry.inCurrent ? { ...entry, inPrevious: true } : entry))
        : entries,
    ),
  )

/** Inputs for Property 2, with the one id of `current` that `previous` lacks. */
interface OneNewCase extends OverdueSets {
  readonly newId: TaskId
  readonly newTitle: string
}

/**
 * Inputs for Property 2. The new entry is in the current map only, inserted at
 * any position. Every other current id is also put into the previous set
 * (shared); ids outside the current map keep their free place in the previous
 * set (removed or absent). Other entries with the new id are dropped, so the
 * ids stay distinct.
 */
const arbOneNewCase: fc.Arbitrary<OneNewCase> = fc
  .tuple(fc.record({ id: arbTaskId, title: arbTitle }), arbIdEntries, fc.nat())
  .map(([fresh, entries, position]) => {
    const others = entries
      .filter((entry) => entry.id !== fresh.id)
      .map((entry) => (entry.inCurrent ? { ...entry, inPrevious: true } : entry))
    const newEntry: IdEntry = { ...fresh, inPrevious: false, inCurrent: true }
    const placed = others.toSpliced(position % (others.length + 1), 0, newEntry)
    return { ...toSets(placed), newId: fresh.id, newTitle: fresh.title }
  })

/** Where an id sits in Property 3: current only, previous only, both, or neither. */
type Role = 'new' | 'removed' | 'shared' | 'absent'

const PLACEMENT: Readonly<Record<Role, Pick<IdEntry, 'inPrevious' | 'inCurrent'>>> = {
  new: { inPrevious: false, inCurrent: true },
  removed: { inPrevious: true, inCurrent: false },
  shared: { inPrevious: true, inCurrent: true },
  absent: { inPrevious: false, inCurrent: false },
}

/** Inputs for Property 3, with the number of new and of removed ids. */
interface ManyNewCase extends OverdueSets {
  readonly newCount: number
  readonly removedCount: number
}

/**
 * Inputs for Property 3. Distinct ids, each with a title, a role and a sort
 * key. The first two drawn entries are forced to 'new' and the third to
 * 'removed', so at least two ids are new and at least one previous id is gone
 * from the current map; the rest keep their drawn role. The entries are then
 * sorted by key, so new, removed and shared ids are interleaved in any order.
 */
const arbManyNewCase: fc.Arbitrary<ManyNewCase> = fc
  .uniqueArray(
    fc.record({
      id: arbTaskId,
      title: arbTitle,
      role: fc.constantFrom<Role>('new', 'removed', 'shared', 'absent'),
      key: fc.nat(),
    }),
    { selector: (drawn) => drawn.id, minLength: 3, maxLength: 16 },
  )
  .map((drawn) => {
    const placed = drawn
      .map((entry, index) => {
        const role: Role = index < 2 ? 'new' : index === 2 ? 'removed' : entry.role
        const idEntry: IdEntry = { id: entry.id, title: entry.title, ...PLACEMENT[role] }
        return { key: entry.key, role, idEntry }
      })
      .toSorted((a, b) => a.key - b.key)
    return {
      ...toSets(placed.map((p) => p.idEntry)),
      newCount: placed.filter((p) => p.role === 'new').length,
      removedCount: placed.filter((p) => p.role === 'removed').length,
    }
  })

describe('overdue-announcement properties', () => {
  // Feature: mobile-accessibility, Property 1: Silence exactly when nothing is new
  it('is the empty string exactly when every current id is in the previous set', () => {
    /** **Validates: Requirements 2.3, 4.1** */
    fc.assert(
      fc.property(arbSilenceCase, ({ previous, current }) => {
        const nothingNew = [...current.keys()].every((id) => previous.has(id))
        expect(overdueAnnouncementText(previous, current) === '').toBe(nothingNew)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: mobile-accessibility, Property 2: One new id names its task
  it('names the task with its title verbatim when exactly one current id is new', () => {
    /** **Validates: Requirements 2.1, 4.1** */
    fc.assert(
      fc.property(arbOneNewCase, ({ previous, current, newId, newTitle }) => {
        // The generator really produced exactly one new id, mapped to its title.
        expect([...current.keys()].filter((id) => !previous.has(id))).toEqual([newId])
        expect(current.get(newId)).toBe(newTitle)
        expect(overdueAnnouncementText(previous, current)).toBe(`${newTitle} is now overdue`)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: mobile-accessibility, Property 3: Two or more new ids give the count
  it('gives the count of new ids when two or more are new, however many were removed', () => {
    /** **Validates: Requirements 2.1, 4.1** */
    fc.assert(
      fc.property(arbManyNewCase, ({ previous, current, newCount, removedCount }) => {
        // The generator really produced n >= 2 new ids and at least one removed id.
        const newIds = [...current.keys()].filter((id) => !previous.has(id))
        const removedIds = [...previous].filter((id) => !current.has(id))
        expect(newIds).toHaveLength(newCount)
        expect(newCount).toBeGreaterThanOrEqual(2)
        expect(removedIds).toHaveLength(removedCount)
        expect(removedCount).toBeGreaterThanOrEqual(1)
        expect(overdueAnnouncementText(previous, current)).toBe(
          `${String(newCount)} tasks are now overdue`,
        )
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
