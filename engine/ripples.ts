import type { OutcomeId } from '@/engine/contracts'
import table from '@/engine/ripples.json'

// What usually came with an ending in past games. History only: it is not a finding,
// the script writer never sees it, and it says nothing about this week's players.
// The counts are built by backtest/ripples.ts.

export const RIPPLE_ROLES = ['qb_attempts', 'qb_yards', 'rb_carries', 'rb_yards', 'wr1_yards', 'wr2_yards', 'te_yards'] as const
export type RippleRole = (typeof RIPPLE_ROLES)[number]
export const RIPPLE_LABELS: Record<RippleRole, string> = {
  qb_attempts: 'Quarterback, pass attempts',
  qb_yards: 'Quarterback, passing yards',
  rb_carries: 'Lead back, carries',
  rb_yards: 'Lead back, rushing yards',
  wr1_yards: 'Top receiver, yards',
  wr2_yards: 'Second receiver, yards',
  te_yards: 'Top tight end, yards',
}

// An ending as one team sees it.
export const ENDING_PARTS = {
  result: ['any', 'win', 'loss'],
  spread: ['any', 'cover', 'miss'],
  total: ['any', 'over', 'under'],
  margin: ['any', 'blowout', 'one_score'],
} as const
type Ending = { [Part in keyof typeof ENDING_PARTS]: (typeof ENDING_PARTS)[Part][number] }
export type Cell = [hits: number, games: number][] // in RIPPLE_ROLES order
export const cellKey = ({ result, spread, total, margin }: Ending) => [result, spread, total, margin].join('.')

const cells = table.cells as unknown as Record<string, Cell>
export const RIPPLES_COVER = table.covers

// Both set before looking at which rows they would mark. At 100 games, chance alone
// moves a rate by about 10 points at most, 19 times in 20.
export const MIN_GAMES = 100
export const STANDS_OUT = 10 // percentage points

export type RippleRow = { role: RippleRole; rate: number; games: number; usual: number; stands_out: boolean }
/** The highlighted rows, split by direction, for saying the result in words. */
export const moved = (rows: readonly RippleRow[]) => ({
  more: rows.filter(row => row.stands_out && row.rate > row.usual),
  less: rows.filter(row => row.stands_out && row.rate < row.usual),
})

export type Ripples =
  | { state: 'none' } // nothing picked
  | { state: 'impossible' } // the picks contradict each other at this line
  | { state: 'too_few'; games: number }
  // One entry for both teams when the picks do not tell them apart.
  | { state: 'ok'; sides: { side: 'home' | 'away' | 'either'; rows: RippleRow[] }[] }

function endingFor(side: 'home' | 'away', picks: readonly OutcomeId[]): Ending {
  const other = side === 'home' ? 'away' : 'home'
  const has = (id: OutcomeId) => picks.includes(id)
  return {
    result: has(`${side}_win`) ? 'win' : has(`${other}_win`) ? 'loss' : 'any',
    spread: has(`${side}_cover`) ? 'cover' : has(`${other}_cover`) ? 'miss' : 'any',
    total: has('game_over') ? 'over' : has('game_under') ? 'under' : 'any',
    margin: has('blowout') ? 'blowout' : has('one_score') ? 'one_score' : 'any',
  }
}

// Is there any final margin that fits every pick?
function possible(picks: readonly OutcomeId[], homeSpread: number | null): boolean {
  for (let margin = -70; margin <= 70; margin += 1) {
    const fits = picks.every(id => {
      switch (id) {
        case 'home_win': return margin > 0
        case 'away_win': return margin < 0
        case 'home_cover': return homeSpread === null || margin + homeSpread > 0
        case 'away_cover': return homeSpread === null || margin + homeSpread < 0
        case 'blowout': return Math.abs(margin) >= 14
        case 'one_score': return Math.abs(margin) <= 8
        default: return true
      }
    })
    if (fits) return true
  }
  return false
}

export function ripples(picks: readonly OutcomeId[], homeSpread: number | null): Ripples {
  if (!picks.length) return { state: 'none' }
  if (!possible(picks, homeSpread)) return { state: 'impossible' }
  const usual = cells['any.any.any.any']
  const home = endingFor('home', picks)
  const same = home.result === 'any' && home.spread === 'any'
  const sides = same ? (['either'] as const) : (['away', 'home'] as const)
  const found = sides.map(side => ({ side, cell: cells[cellKey(side === 'either' ? home : endingFor(side, picks))] }))
  const fewest = Math.min(...found.flatMap(({ cell }) => cell.map(([, games]) => games)))
  if (fewest < MIN_GAMES) return { state: 'too_few', games: fewest }
  return {
    state: 'ok',
    sides: found.map(({ side, cell }) => ({
      side,
      rows: RIPPLE_ROLES.map((role, index) => {
        const [hits, games] = cell[index]
        const rate = hits / games
        const base = usual[index][0] / usual[index][1]
        // Compared as shown, so the page never marks a gap the reader cannot see.
        const gap = Math.abs(Math.round(rate * 100) - Math.round(base * 100))
        return { role, rate, games, usual: base, stands_out: gap >= STANDS_OUT }
      }),
    })),
  }
}
