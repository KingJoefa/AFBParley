import { describe, expect, it } from 'vitest'
import { deriveTeamRestContext } from '@/lib/data/providers/rest'
import { isKickoffTbd } from '@/lib/nfl/game'
import { loadSchedule, loadSeasonGames } from '@/lib/nfl/schedule'

const season = loadSeasonGames(2026)

describe('kickoff times', () => {
  it('treats only midnight Eastern as an unset time, on both sides of DST', () => {
    expect(isKickoffTbd('2027-01-10T05:00:00.000Z')).toBe(true)
    expect(isKickoffTbd('2026-10-11T04:00:00.000Z')).toBe(true)
    expect(isKickoffTbd('2027-01-10T18:00:00.000Z')).toBe(false)
  })

  // Guards the refreshed data against a re-import from a stale source.
  it('has a set time for every game through Week 17', () => {
    const unset = season.filter(game => game.week <= 17 && isKickoffTbd(game.kickoff))
    expect(unset.map(game => game.game_id)).toEqual([])
  })

  it('labels unset times as TBD instead of midnight', () => {
    const week = loadSchedule({ season: 2026, week: 18 })
    expect(week.games.map(game => game.time)).toEqual(Array(16).fill('Time TBD'))
  })

  it('keeps a TBD week current through its game day', () => {
    expect(loadSchedule({ season: 2026, now: new Date('2027-01-05T12:00:00Z') }).week).toBe(18)
    expect(loadSchedule({ season: 2026, now: new Date('2027-01-10T23:00:00Z') }).week).toBe(18)
  })

  it('counts calendar days when the upcoming kickoff time is unset', () => {
    // Week 17 Sunday 1 PM to the Week 18 placeholder is 6.5 days minus two hours of clock time.
    const game = season.find(candidate => candidate.game_id === '2026-wk18-TB-at-NO')!
    const context = deriveTeamRestContext({ game, team: 'TB', seasonGames: season })

    expect(context.turnaround_days).toBe(7)
    expect(context.schedule_spot).toBe('standard')
    expect(context.kickoff_time_tbd).toBe(true)
  })
})
