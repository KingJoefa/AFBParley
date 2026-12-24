import { describe, expect, it } from 'vitest'
import schedule from '@/data/schedules/2026.json'
import { createGameId, GameSchema, gameWindowEnd, isKickoffTbd } from '@/lib/nfl/game'

describe('game ids', () => {
  it('are stable and scoped to the season and week, playoffs included', () => {
    expect(createGameId({ season: 2026, week: 22, awayTeam: 'NE', homeTeam: 'SEA' })).toBe('2026-wk22-NE-at-SEA')
  })

  it('reject a team playing itself', () => {
    expect(GameSchema.safeParse({
      game_id: '2026-wk22-NE-at-NE', season: 2026, week: 22, away_team: 'NE', home_team: 'NE',
      kickoff: '2027-02-14T23:30:00Z', display: 'x',
    }).success).toBe(false)
  })
})

describe('kickoff times', () => {
  it('treats only midnight Eastern as an unset time, on both sides of DST', () => {
    expect(isKickoffTbd('2027-01-10T05:00:00.000Z')).toBe(true)
    expect(isKickoffTbd('2026-10-11T04:00:00.000Z')).toBe(true)
    expect(isKickoffTbd('2027-01-10T18:00:00.000Z')).toBe(false)
  })

  it('keeps a TBD game current through its game day', () => {
    expect(gameWindowEnd('2027-01-10T05:00:00.000Z')).toBeGreaterThan(Date.parse('2027-01-10T23:00:00Z'))
  })

  // Guards the saved fallback schedule against a re-import from a stale source.
  it('are set for every saved game through Week 17', () => {
    expect(schedule.games.filter(game => game.week <= 17 && isKickoffTbd(game.kickoff))).toEqual([])
  })
})
