import type { OutcomeId } from '@/engine/contracts'
import table from '@/engine/fit.json'
import { RIPPLE_ROLES, STANDS_OUT, type RippleRole } from '@/engine/ripples'

// Do two ideas a reader picked tend to happen in the same game? History only, like
// engine/ripples.ts: not a finding, never shown to the writer, and not a reason to bet.
// The counts are built by backtest/ripples.ts.

/** One player idea: this role beats his own season average. */
export type Idea = `${'home' | 'away'}.${RippleRole}`
export const MAX_IDEAS = 4 // more would bury the reader in pairs

// An ending as one team sees it, one part at a time.
export const FIT_ENDINGS = ['win', 'loss', 'cover', 'miss', 'over', 'under', 'blowout', 'one_score'] as const
export type FitEnding = (typeof FIT_ENDINGS)[number]

// When the first thing happened, how often the second did, next to how often it does in
// all the same kind of games. `steady`: the link points the same way in 2015-24 and 2025-26.
export type FitCell = [given: number, hits: number, games: number, usual: number, steady: 0 | 1]
const cells = table.cells as unknown as Record<string, FitCell>
export const FIT_COVERS = table.covers

// Keys. Roles go in RIPPLE_ROLES order, so the order of taps never changes an answer.
export const sameTeamKey = (first: RippleRole, second: RippleRole) => `same.${first}.${second}`
export const opponentKey = (first: RippleRole, second: RippleRole) => `opponent.${first}.${second}`
export const endingKey = (ending: FitEnding, role: RippleRole) => `${ending}.${role}`

export type Verdict = 'together' | 'against' | 'little'
export type Pair = { first: Idea | OutcomeId; second: Idea; verdict: Verdict; rate: number; usual: number; given: number }

const parts = (idea: Idea) => idea.split('.') as ['home' | 'away', RippleRole]
const rank = (idea: Idea) => RIPPLE_ROLES.indexOf(parts(idea)[1])

function endingFor(outcome: OutcomeId, side: 'home' | 'away'): FitEnding {
  switch (outcome) {
    case 'home_win': return side === 'home' ? 'win' : 'loss'
    case 'away_win': return side === 'away' ? 'win' : 'loss'
    case 'home_cover': return side === 'home' ? 'cover' : 'miss'
    case 'away_cover': return side === 'away' ? 'cover' : 'miss'
    case 'game_over': return 'over'
    case 'game_under': return 'under'
    default: return outcome
  }
}

function judge(first: Pair['first'], second: Idea, key: string): Pair {
  const [given, hits, games, usualHits, steady] = cells[key]
  const rate = hits / given
  const usual = usualHits / games
  // Compared as shown, so the page never marks a gap the reader cannot see.
  const gap = Math.round(rate * 100) - Math.round(usual * 100)
  const verdict = !steady || Math.abs(gap) < STANDS_OUT ? 'little' : gap > 0 ? 'together' : 'against'
  return { first, second, verdict, rate, usual, given }
}

const ORDER: Record<Verdict, number> = { against: 0, together: 1, little: 2 }

/** Every pair with at least one player idea in it, clashes first. Endings are not compared with each other. */
export function fit(ideas: readonly Idea[], outcomes: readonly OutcomeId[]): Pair[] {
  const sorted = [...ideas].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
  return [
    ...sorted.flatMap(idea => outcomes.map(outcome => {
      const [side, role] = parts(idea)
      return judge(outcome, idea, endingKey(endingFor(outcome, side), role))
    })),
    ...sorted.flatMap((first, index) => sorted.slice(index + 1).map(second => {
      const [[sideA, a], [sideB, b]] = [parts(first), parts(second)]
      return judge(first, second, sideA === sideB ? sameTeamKey(a, b) : opponentKey(a, b))
    })),
  ].sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict])
}
