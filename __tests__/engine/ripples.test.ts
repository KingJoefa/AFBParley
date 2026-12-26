import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { OUTCOME_GROUP, OUTCOME_IDS, type OutcomeId } from '@/engine/contracts'
import { ENDING_PARTS, MIN_GAMES, RIPPLE_ROLES, moved, ripples, type Cell } from '@/engine/ripples'
import table from '@/engine/ripples.json'

const cells = table.cells as unknown as Record<string, Cell>
const EVERY = 'any.any.any.any'
const ok = (picks: OutcomeId[], spread: number | null = -3) => {
  const found = ripples(picks, spread)
  if (found.state !== 'ok') throw new Error(found.state)
  return found.sides
}

// Every legal set of picks: at most one per group.
const legal = OUTCOME_IDS.reduce<OutcomeId[][]>((sets, id) => [
  ...sets,
  ...sets.filter(set => !set.some(other => OUTCOME_GROUP[other] === OUTCOME_GROUP[id])).map(set => [...set, id]),
], [[]])

describe('ripples table', () => {
  it('has every ending, with sane counts', () => {
    const size = Object.values(ENDING_PARTS).reduce((product, part) => product * part.length, 1)
    expect(Object.keys(cells)).toHaveLength(size)
    for (const cell of Object.values(cells)) {
      expect(cell).toHaveLength(RIPPLE_ROLES.length)
      cell.forEach(([hits, games], index) => {
        expect(hits).toBeGreaterThanOrEqual(0)
        expect(hits).toBeLessThanOrEqual(games)
        expect(games).toBeLessThanOrEqual(cells[EVERY][index][1])
      })
    }
  })

  it('never counts a game as both a win and a loss', () => {
    RIPPLE_ROLES.forEach((_, index) => {
      const sum = cells['win.any.any.any'][index][1] + cells['loss.any.any.any'][index][1]
      expect(sum).toBeLessThanOrEqual(cells[EVERY][index][1])
      expect(sum).toBeGreaterThan(cells[EVERY][index][1] * 0.98) // the rest are ties
    })
  })
})

describe('ripples', () => {
  it('says nothing until an ending is picked', () => {
    expect(ripples([], -3)).toEqual({ state: 'none' })
  })

  it('gives the winner and the loser their own numbers', () => {
    const [away, home] = ok(['home_win'])
    expect([away.side, home.side]).toEqual(['away', 'home'])
    const carries = RIPPLE_ROLES.indexOf('rb_carries')
    expect(home.rows[carries].rate).toBeGreaterThan(home.rows[carries].usual)
    expect(away.rows[carries].rate).toBeLessThan(away.rows[carries].usual)
    const flipped = ok(['away_win'])
    expect(flipped[0].rows).toEqual(home.rows)
    expect(flipped[1].rows).toEqual(away.rows)
  })

  it('does not split the teams when the ending does not', () => {
    expect(ok(['game_over', 'one_score']).map(({ side }) => side)).toEqual(['either'])
  })

  it('refuses picks that contradict each other at this line', () => {
    expect(ripples(['home_win', 'away_cover', 'blowout'], -3).state).toBe('impossible')
    expect(ripples(['away_win', 'home_cover'], -3).state).toBe('impossible')
    expect(ripples(['away_win', 'home_cover'], 3).state).not.toBe('impossible')
    // A heavy favorite can win by 14 and still not cover, but that is rare.
    expect(ripples(['home_win', 'away_cover', 'blowout'], -17).state).toBe('too_few')
  })

  it('never shows a rate from a small sample, whatever is picked', () => {
    for (const picks of legal) {
      for (const spread of [-17, -3, 0, 3, 17, null]) {
        const found = ripples(picks, spread)
        if (found.state !== 'ok') continue
        for (const row of found.sides.flatMap(side => side.rows)) {
          expect(row.games).toBeGreaterThanOrEqual(MIN_GAMES)
          expect(row.stands_out).toBe(Math.abs(Math.round(row.rate * 100) - Math.round(row.usual * 100)) >= 10)
        }
      }
    }
  })

  it('stays out of the findings and the writer', () => {
    const files = ['engine/story.ts', 'engine/verify.ts', 'lib/server/model.ts', 'app/api/script/route.ts', 'app/api/game/route.ts',
      ...readdirSync(path.resolve('engine/lenses')).map(name => `engine/lenses/${name}`)]
    for (const file of files) expect(readFileSync(path.resolve(file), 'utf8')).not.toMatch(/ripples|engine\/fit/i)
  })
})

describe('moved', () => {
  it('names every highlighted row once, in the direction it moved', () => {
    for (const picks of legal) {
      const found = ripples(picks, -3)
      if (found.state !== 'ok') continue
      for (const { rows } of found.sides) {
        const { more, less } = moved(rows)
        expect(more.length + less.length).toBe(rows.filter(row => row.stands_out).length)
        expect(more.every(row => row.rate > row.usual)).toBe(true)
        expect(less.every(row => row.rate < row.usual)).toBe(true)
      }
    }
  })
})
