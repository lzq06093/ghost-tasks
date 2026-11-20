import { describe, expect, it } from 'vitest'
import { overdueAnnouncementText } from './overdue-announcement.ts'

describe('overdueAnnouncementText', () => {
  it('names the task when one id is new (2.1)', () => {
    const previous = new Set(['task-1'])
    const current = new Map([
      ['task-1', 'Read chapter 3'],
      ['task-2', 'Essay draft'],
    ])
    expect(overdueAnnouncementText(previous, current)).toBe('Essay draft is now overdue')
  })

  it('gives the count when three ids are new (2.1)', () => {
    const previous = new Set(['task-1'])
    const current = new Map([
      ['task-1', 'Read chapter 3'],
      ['task-2', 'Essay draft'],
      ['task-3', 'Lab report'],
      ['task-4', 'Flashcards'],
    ])
    expect(overdueAnnouncementText(previous, current)).toBe('3 tasks are now overdue')
  })

  it('stays silent when ids were only removed (2.3)', () => {
    const previous = new Set(['task-1', 'task-2', 'task-3'])
    const current = new Map([['task-2', 'Essay draft']])
    expect(overdueAnnouncementText(previous, current)).toBe('')
  })

  it('stays silent when the set is unchanged (2.3)', () => {
    const previous = new Set(['task-1', 'task-2'])
    const current = new Map([
      ['task-1', 'Read chapter 3'],
      ['task-2', 'Essay draft'],
    ])
    expect(overdueAnnouncementText(previous, current)).toBe('')
  })
})
