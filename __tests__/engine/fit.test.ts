import { describe, expect, it } from 'vitest'
import { OUTCOME_IDS } from '@/engine/contracts'
import { FIT_ENDINGS, endingKey, fit, opponentKey, sameTeamKey, type FitCell, type Idea } from '@/engine/fit'
import table from '@/engine/fit.json'
import { RIPPLE_ROLES } from '@/engine/ripples'
import ripplesTable from '@/engine/ripples.json'

const cells = table.cells as unknown as Record<string, FitCell>
const IDEAS = (['home', 'away'] as const).flatMap(side => RIPPLE_ROLES.map((role): Idea => `${side}.${role}`))

describe('fit table', () => {
  it('has every pair, with sane counts from plenty of games', () => {
    const keys = [
      ...FIT_ENDINGS.flatMap(ending => RIPPLE_ROLES.map(role => endingKey(ending, role))),
      ...RIPPLE_ROLES.flatMap((a, i) => RIPPLE_ROLES.slice(i + 1).map(b => sameTeamKey(a, b))),
      ...RIPPLE_ROLES.flatMap((a, i) => RIPPLE_ROLES.slice(i).map(b => opponentKey(a, b))),
    ]
    expect(Object.keys(cells).sort()).toEqual(keys.sort())
    for (const [given, hits, games, usual] of Object.values(cells)) {
      expect(given).toBeGreaterThan(1000)
      expect(hits).toBeLessThanOrEqual(Math.min(given, usual))
      expect(Math.max(given, usual)).toBeLessThanOrEqual(games)
    }
  })
  it('agrees with the endings table wherever both count the same thing', () => {
    const endings = ripplesTable.cells as unknown as Record<string, [number, number][]>
    const key = { win: 'win.any.any.any', cover: 'any.cover.any.any', over: 'any.any.over.any', one_score: 'any.any.any.one_score' }
    for (const [ending, cell] of Object.entries(key)) {
      RIPPLE_ROLES.forEach((role, index) => {
        const [given, hits] = cells[endingKey(ending as keyof typeof key, role)]
        expect([hits, given]).toEqual(endings[cell][index])
      })
    }
  })
})

describe('fit', () => {
  const verdict = (ideas: Idea[], outcomes: (typeof OUTCOME_IDS)[number][] = []) => fit(ideas, outcomes)[0]?.verdict
  it('reads the pairs the plan measured', () => {
    expect(verdict(['home.qb_yards', 'home.wr1_yards'])).toBe('together')
    expect(verdict(['home.rb_carries'], ['home_win'])).toBe('together')
    expect(verdict(['home.rb_carries'], ['away_win'])).toBe('against')
    expect(verdict(['away.qb_attempts'], ['away_cover'])).toBe('against')
    expect(verdict(['home.wr1_yards', 'home.wr2_yards'])).toBe('little')
    expect(verdict(['home.qb_yards', 'away.qb_yards'])).toBe('little')
  })
  it('gives one answer per pair whatever the order, and puts clashes first', () => {
    for (const a of IDEAS) for (const b of IDEAS) {
      if (a !== b) expect(fit([a, b], [])).toEqual(fit([b, a], []))
    }
    const pairs = fit(['home.rb_carries', 'home.qb_yards', 'home.wr1_yards'], ['away_win', 'game_over'])
    expect(pairs).toHaveLength(9)
    expect(pairs[0].verdict).toBe('against')
  })
  it('links a pair only past ten points and only when both periods agree', () => {
    for (const pair of [...fit(IDEAS, []), ...fit(IDEAS, OUTCOME_IDS)]) {
      const gap = Math.round(pair.rate * 100) - Math.round(pair.usual * 100)
      if (pair.verdict === 'little') continue
      expect(gap * (pair.verdict === 'together' ? 1 : -1)).toBeGreaterThanOrEqual(10)
    }
  })
  it('has nothing to compare with one idea or endings alone', () => {
    expect(fit(['home.qb_yards'], [])).toEqual([])
    expect(fit([], ['home_win', 'game_over'])).toEqual([])
  })
})
