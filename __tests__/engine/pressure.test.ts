import { describe, expect, it } from 'vitest'
import sample from '@/engine/sample-week.json'
import { FindingSchema, WeekFileSchema, type Metric, type Side, type WeekGame } from '@/engine/contracts'
import { pressure, PRESSURE_RULES } from '@/engine/lenses/pressure'
import { quarterbackNotes } from '@/engine/lenses/shared'

const base = WeekFileSchema.parse(sample).games[0] // Texans at Eagles
const metric = (value: number, rank: number): Metric => ({ value, rank, z: (16.5 - rank) / 9 })
const side = (from: Side, allowed: number, rush: number, change: Partial<Side> = {}): Side => ({
  ...from,
  quarterback: { ...from.quarterback!, name: 'Sam Starter', changed: false, share: 0.95, report_status: 'none' },
  features: { ...from.features!, off_pressure_allowed: metric(0.19, allowed), def_pressure: metric(0.14, rush) },
  ...change,
})
const game = (home: Side, away: Side): WeekGame => ({ ...base, home, away })
const input = (value: WeekGame) => ({ game: value, weather: null, weatherNote: null })
const run = (value: WeekGame) => FindingSchema.parse(pressure(input(value)))

describe('pressure lens', () => {
  it('names the team with the edge when bottom-ten protection meets a top-ten rush', () => {
    const value = game(side(base.home, 23, 20), side(base.away, 12, 10))
    const finding = run(value)
    expect(finding.state).toBe('material')
    expect(finding.headline).toBe("The Texans pass rush has a clear edge on the Eagles' protection.")
    expect(finding.detail).toContain('19% of pass plays (23rd in the league at avoiding it')
    expect(PRESSURE_RULES.pressure_cover(input(value))).toBe('away_cover')
  })

  it.each([[22, 10], [23, 11]])('is quiet just short of the line (%i, %i)', (allowed, rush) => {
    expect(run(game(side(base.home, allowed, 20), side(base.away, 12, rush))).state).toBe('quiet')
  })

  it('handles an edge on both sides without picking one', () => {
    const value = game(side(base.home, 30, 2), side(base.away, 25, 5))
    expect(run(value).headline).toMatch(/^Both pass rushes/)
    expect(PRESSURE_RULES.pressure_cover(input(value))).toBeNull()
  })

  it('ties every fact to its team', () => {
    const { facts } = run(game(side(base.home, 23, 20), side(base.away, 12, 10)))
    expect(new Set(facts.map(fact => fact.id)).size).toBe(8)
    for (const fact of facts) expect(fact.label).toContain(fact.team === 'PHI' ? 'Eagles' : 'Texans')
  })

  it('warns when the numbers belong to another quarterback', () => {
    const home = side(base.home, 23, 20)
    const changed = { ...home, quarterback: { ...home.quarterback!, changed: true, share: 0.2 } }
    // Back after one missed game: the season numbers are still his.
    const back = { ...home, quarterback: { ...home.quarterback!, changed: true, share: 0.94 } }
    const out = { ...home, quarterback: { ...home.quarterback!, report_status: 'out' as const } }
    const away = side(base.away, 12, 10)
    expect(run(game(changed, away)).caveats[0]).toContain('other quarterbacks, not Sam Starter')
    expect(run(game(back, away)).caveats).toEqual([])
    expect(run(game(out, away)).caveats).toEqual([])
    expect(quarterbackNotes(game(out, away))[0]).toContain('listed as out')
    expect(run(game(home, away)).caveats).toEqual([])
  })

  it('says so when there is too little to go on', () => {
    const away = side(base.away, 12, 10)
    const early = { ...away, features: { ...away.features!, games: 2 } }
    expect(run(game(side(base.home, 23, 20), early)).state).toBe('no_data')
    expect(run(game({ ...base.home, features: null }, away))).toMatchObject({ state: 'no_data', facts: [] })
  })
})
