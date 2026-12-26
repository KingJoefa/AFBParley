import { nickname, outcomeText } from '@/components/format'
import type { OutcomeId, WeekGame } from '@/engine/contracts'
import { FIT_COVERS, MAX_IDEAS, fit, type Idea, type Pair, type Verdict } from '@/engine/fit'
import { RIPPLE_ROLES, type RippleRole } from '@/engine/ripples'

const percent = (value: number) => `${Math.round(value * 100)}%`

const SHORT: Record<RippleRole, string> = {
  qb_attempts: 'QB pass attempts',
  qb_yards: 'QB passing yards',
  rb_carries: 'Lead back carries',
  rb_yards: 'Lead back yards',
  wr1_yards: 'Top receiver yards',
  wr2_yards: 'Second receiver yards',
  te_yards: 'Tight end yards',
}
const GROUPS: [Verdict, string][] = [
  ['against', 'Work against each other'],
  ['together', 'Belong together'],
  ['little', 'Little or no link'],
]

export default function FitCheck({ item, ideas, outcomes, onToggle }: {
  item: WeekGame
  ideas: Idea[]
  outcomes: OutcomeId[]
  onToggle: (idea: Idea) => void
}) {
  const full = ideas.length >= MAX_IDEAS
  const teams = [['away', nickname(item.game.away_team)], ['home', nickname(item.game.home_team)]] as const
  const name = (id: Pair['first']) => {
    if (!id.includes('.')) return outcomeText(id as OutcomeId, item)
    const [side, role] = id.split('.') as ['home' | 'away', RippleRole]
    const short = SHORT[role]
    return `${nickname(item.game[`${side}_team`])} ${short.startsWith('QB') ? short : short[0].toLowerCase() + short.slice(1)}`
  }
  const pairs = fit(ideas, outcomes)
  return (
    <section className="mt-8" aria-labelledby="fit">
      <h3 id="fit" className="font-display text-2xl font-bold">Do your ideas fit together?</h3>
      <p className="mt-1 max-w-prose text-sm text-soft">
        Pick up to {MAX_IDEAS}. Each one means that player beats his own season average. Any ending you picked above counts too.
      </p>
      <div className="mt-3 grid max-w-3xl gap-x-6 gap-y-4 sm:grid-cols-2">
        {teams.map(([side, team]) => (
          <div key={side} role="group" aria-labelledby={`fit-${side}`}>
            <p id={`fit-${side}`} className="mb-1 text-sm font-semibold">{team}</p>
            <div className="grid grid-cols-2 gap-2">
              {RIPPLE_ROLES.map(role => {
                const idea: Idea = `${side}.${role}`
                const picked = ideas.includes(idea)
                return (
                  <button
                    key={role} type="button" className="chip disabled:cursor-not-allowed disabled:text-soft disabled:opacity-60 disabled:hover:border-rule"
                    aria-pressed={picked} disabled={full && !picked} onClick={() => onToggle(idea)}
                  >
                    {SHORT[role]}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      <div aria-live="polite">
        {ideas.length > 0 && !pairs.length && <p className="mt-4 text-soft">Pick one more idea, or an ending above, to compare.</p>}
        {pairs.length > 0 && (
          <div className="mt-5 max-w-3xl bg-white px-4 py-4 sm:px-5">
            {GROUPS.map(([verdict, label]) => {
              const found = pairs.filter(pair => pair.verdict === verdict)
              return found.length > 0 && (
                <div key={verdict} className="mb-4">
                  <h4 className="border-b border-rule pb-1 font-display text-lg font-semibold leading-tight">{label}</h4>
                  <ul className="divide-y divide-rule">
                    {found.map(({ first, second, rate, usual, given }) => (
                      <li key={`${first} ${second}`} className="py-2">
                        <p className="font-medium">{verdict === 'little' ? <>{name(first)} + {name(second)}</> : <mark>{name(first)} + {name(second)}</mark>}</p>
                        <p className="text-sm tabular-nums text-soft">
                          With the first, the second happened {percent(rate)} of the time. Usually {percent(usual)}. From {given.toLocaleString('en-US')} past cases.
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
            <p className="max-w-prose text-sm">
              <strong className="font-semibold">A good fit is not an edge.</strong> Sportsbooks already price these links into same-game parlays.
            </p>
            <p className="mt-1 max-w-prose text-sm text-soft">
              A link means at least 10 points from usual, in the same direction before and since 2025. Two at a time only: pairs that fit do not
              make the whole set likely. From {FIT_COVERS}, for these roles across the league, not these players.
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
