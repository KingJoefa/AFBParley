import { describe, expect, it } from 'vitest'
import sample from '@/engine/sample-week.json'
import { FindingSchema, WeekFileSchema, type Finding, type Metric, type Side, type TeamFeatures, type WeekGame } from '@/engine/contracts'
import { runLenses } from '@/engine/lenses'
import { bigplays, bigplaysClaims } from '@/engine/lenses/bigplays'
import { blitz, blitzClaims } from '@/engine/lenses/blitz'
import { playcalling, playcallingClaims } from '@/engine/lenses/playcalling'
import { pressure } from '@/engine/lenses/pressure'
import { buildStoryPrompt } from '@/engine/story'
import tracks from '@/engine/track-record.json'

const week = WeekFileSchema.parse(sample)
const base = week.games[0] // Texans at Eagles
const NEW = ['playcalling', 'bigplays', 'blitz'] as const
const metric = (rank: number, value = 0.05): Metric => ({ value, rank, z: (16.5 - rank) / 9 })
const input = (game: WeekGame) => ({ game, weather: null, weatherNote: null })
const AVERAGE: Partial<TeamFeatures> = {
  pass_rate_over_expected: metric(16), def_pass_lean: metric(16), off_big_pass: metric(16), def_big_pass: metric(16), def_blitz: metric(16, 0.3),
}
const side = (from: Side, features: Partial<TeamFeatures>, share = 0.95): Side => ({
  ...from,
  quarterback: { ...from.quarterback!, name: 'Sam Starter', changed: false, share, report_status: 'none' },
  features: { ...from.features!, ...AVERAGE, ...features },
})
const game = (home: Partial<TeamFeatures>, away: Partial<TeamFeatures>, homeShare?: number): WeekGame =>
  ({ ...base, home: side(base.home, home, homeShare), away: side(base.away, away) })
const check = (finding: Finding) => FindingSchema.parse(finding)

describe('play calling lens', () => {
  const at = (habit: number, draws: number) => game({ pass_rate_over_expected: metric(habit, 0.041) }, { def_pass_lean: metric(draws, -0.01) })
  it('fires when a top-ten passing team meets a top-ten defense to pass on', () => {
    const finding = check(playcalling(input(at(10, 10))))
    expect(finding.state).toBe('material')
    expect(finding.headline).toBe('The Eagles like to throw, and the Texans are a team opponents throw on.')
    expect(finding.detail).toContain('4 percentage points more often than the situation calls for, 10th-most in the league')
    expect(finding.detail).toContain('1 percentage point less often')
    expect(playcallingClaims(input(at(10, 10)))).toEqual([{ id: 'pass_lean', offense: 'home' }])
  })
  it.each([[11, 10], [10, 11]])('is quiet just short of the line (%i, %i)', (habit, draws) => {
    const finding = playcalling(input(at(habit, draws)))
    expect(finding.state).toBe('quiet')
    expect(finding.track_record).toBeUndefined()
  })
})

describe('big plays lens', () => {
  const at = (makes: number, allows: number, share?: number) => game({ off_big_pass: metric(makes, 0.12) }, { def_big_pass: metric(allows, 0.11) }, share)
  it('fires when a top-eight offense meets a bottom-eight defense', () => {
    const finding = check(bigplays(input(at(8, 25))))
    expect(finding.state).toBe('material')
    expect(finding.headline).toBe('The Eagles hit long passes, and the Texans give them up.')
    expect(finding.detail).toContain('12% of pass plays (8th in the league)')
    expect(bigplaysClaims(input(at(8, 25)))).toEqual([{ id: 'big_pass', offense: 'home' }])
  })
  it.each([[9, 25], [8, 24]])('is quiet just short of the line (%i, %i)', (makes, allows) => {
    expect(bigplays(input(at(makes, allows))).state).toBe('quiet')
  })
  it('warns when another quarterback threw most of those passes', () => {
    expect(bigplays(input(at(1, 32, 0.2))).caveats.join()).toContain('other quarterbacks, not Sam Starter')
    expect(bigplays(input(at(1, 32))).caveats.join()).not.toContain('Sam Starter')
  })
})

describe('blitz lens', () => {
  it('fires for a top-four blitzing defense and points at the other offense', () => {
    const value = game({ def_blitz: metric(4, 0.41) }, {})
    const finding = check(blitz(input(value)))
    expect(finding.state).toBe('material')
    expect(finding.headline).toBe('Expect extra rushers from the Eagles, one of the heaviest blitzing defenses.')
    expect(finding.detail).toContain('The Eagles blitz on 41% of pass plays, 4th-most in the league.')
    expect(blitzClaims(input(value))).toEqual([{ id: 'blitz', offense: 'away' }])
    expect(blitz(input(game({ def_blitz: metric(5) }, {}))).state).toBe('quiet')
  })
  it('never says how a quarterback does against it', () => {
    for (const item of week.games) {
      const finding = blitz(input(item))
      expect(JSON.stringify([finding.headline, finding.detail, finding.caveats])).not.toMatch(/quarterback/i)
    }
  })
})

describe('all three', () => {
  it('say so instead of guessing when a published file has no such numbers', () => {
    const old = structuredClone(sample) as { games: Record<'home' | 'away', { features: Record<string, unknown> }>[] }
    for (const item of old.games) for (const key of ['home', 'away'] as const) {
      for (const name of ['def_pass_lean', 'off_big_pass', 'def_big_pass', 'def_blitz']) delete item[key].features[name]
    }
    const findings = runLenses(input(WeekFileSchema.parse(old).games[0]), NEW)
    expect(findings.map(finding => finding.state)).toEqual(['no_data', 'no_data', 'no_data'])
    expect(findings.map(finding => finding.facts.length)).toEqual([0, 0, 0])
  })

  it('ties every fact to its team and keeps ids unique', () => {
    for (const item of week.games) {
      const facts = runLenses(input(item), NEW).flatMap(finding => finding.facts)
      expect(new Set(facts.map(fact => fact.id)).size).toBe(facts.length)
      for (const fact of facts) expect(fact.team).toBe(fact.id.includes('_home_') ? item.game.home_team : item.game.away_team)
    }
  })

  it('never tells the writer a habit is strong or weak, or what the track record is', () => {
    const value = game({ pass_rate_over_expected: metric(1), def_blitz: metric(1, 0.5) }, { def_pass_lean: metric(1), def_blitz: metric(32, 0.1) })
    const findings = runLenses(input(value), ['playcalling', 'blitz'])
    expect(findings[0].track_record).toContain('% of the time')
    const { user } = buildStoryPrompt({ game: value, findings, outcomeIds: [] })
    expect(user).toContain('playcalling_home_habit')
    expect(user).not.toContain('"means"')
    expect(user).not.toMatch(/past matchups|of the time/)
  })
})

describe('track record', () => {
  it('quotes the backtest, including for pressure', () => {
    const value = game({ off_pressure_allowed: metric(30, 0.2) }, { def_pressure: metric(3, 0.2) })
    const { hits, games } = tracks.pressure
    expect(pressure(input(value)).track_record).toBe(
      `In ${games} past matchups like this since 2013, the quarterback was hit or sacked more than usual for the league ${Math.round((hits / games) * 100)}% of the time. About half would be chance.`)
  })
})
