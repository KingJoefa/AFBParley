import { describe, expect, it } from 'vitest'
import sample from '@/engine/sample-week.json'
import { WeekFileSchema } from '@/engine/contracts'
import { addInjuryDates, fetchInjuryNews, parseInjuryNews } from '@/pipeline/injury-news'
import { findLeadBack, type Availability, type CarryRow } from '@/pipeline/lead-back'

const carries = (id: string, shares: Record<number, number>): CarryRow[] =>
  Object.entries(shares).map(([week, share]) => ({ week: Number(week), player_id: id, player: id, share }))
const available = (reserve: string[] = [], report: [string, 'out' | 'doubtful' | 'questionable'][] = []): Availability => ({
  roster: new Map(['lead', 'next', 'third'].map(id => [id, { team: 'PHI', reserve: reserve.includes(id) }])), report: new Map(report),
})
const weeks = [1, 2, 3, 4, 5, 6]
const rows = [
  ...carries('lead', { 1: 0.6, 2: 0.6, 3: 0.6, 4: 0.6 }),
  ...carries('next', { 1: 0.2, 2: 0.2, 5: 0.3 }),
  ...carries('third', { 5: 0.5, 6: 0.7 }),
]

describe('findLeadBack', () => {
  it('ranks who is next by the games since the lead back went out, counting absences as zero', () => {
    const found = findLeadBack('PHI', weeks, rows, available(['lead']))!
    expect(found).toMatchObject({ player: 'lead', status: 'reserve', missed: 2, share: 0.6 })
    expect(found.next).toEqual({ player_id: 'third', player: 'third', usual: 0, since: 0.6 })
  })
  it('ranks by the games with him when he has not missed any, and skips a back who is out', () => {
    const before = rows.filter(row => row.week <= 4)
    expect(findLeadBack('PHI', [1, 2, 3, 4], before, available([], [['lead', 'out']]))!.next).toEqual({ player_id: 'next', player: 'next', usual: 0.1, since: null })
    expect(findLeadBack('PHI', [1, 2, 3, 4], before, available([], [['lead', 'out'], ['next', 'doubtful']]))!.next).toBeNull()
  })
  it('names nobody after three games without him, before four games, or once he has left the team', () => {
    expect(findLeadBack('PHI', [...weeks, 7, 8], rows, available(['lead']))).toBeNull()
    expect(findLeadBack('PHI', [1, 2, 3], rows.filter(row => row.week <= 3), available())).toBeNull()
    expect(findLeadBack('DAL', weeks, rows, available())).toBeNull()
  })
})

describe('injury dates', () => {
  const body = { injuries: [{ displayName: 'Philadelphia Eagles', injuries: [
    { status: 'Out', date: '2026-12-25T23:55Z', athlete: { displayName: 'Larry Leadman Jr.' } },
    { status: 'Active', date: '2026-12-25T23:55Z', athlete: { displayName: 'Someone Else' } },
    { status: 'Out', date: 'soon', athlete: { displayName: 'Bad Date' } },
  ] }] }
  it('dates a missing lead back only when ESPN also has him out', () => {
    const [first] = WeekFileSchema.parse(sample).games
    const back = { player_id: 'a', share: 0.6, missed: 0, next: null }
    const date = (player: string, status: 'out' | 'none') => addInjuryDates(
      [{ ...first, home: { ...first.home, lead_back: { ...back, player, status } } }], parseInjuryNews(body))[0].home.lead_back?.updated_at
    expect(date('Larry Leadman', 'out')).toBe('2026-12-25T23:55:00.000Z')
    expect(date('Larry Leadman', 'none')).toBeUndefined()
    expect(date('Someone Else', 'out')).toBeUndefined()
  })
  it('goes without dates when ESPN is down or changes shape', async () => {
    const answer = (value: unknown) => (async () => new Response(JSON.stringify(value))) as typeof fetch
    expect((await fetchInjuryNews(async () => { throw new Error('down') })).size).toBe(0)
    expect((await fetchInjuryNews(answer({ teams: [] }))).size).toBe(0)
    expect((await fetchInjuryNews(answer(body))).size).toBe(1)
  })
})
