import { nickname } from '@/components/format'
import type { OutcomeId, WeekGame } from '@/engine/contracts'
import { RIPPLES_COVER, RIPPLE_LABELS, ripples } from '@/engine/ripples'

const percent = (value: number) => `${Math.round(value * 100)}%`

export default function Ripples({ item, outcomes }: { item: WeekGame; outcomes: OutcomeId[] }) {
  const found = ripples(outcomes, item.line?.home_spread ?? null)
  if (found.state === 'none') return null
  if (found.state !== 'ok') {
    return (
      <p className="mt-5 border-l-4 border-ink bg-white px-4 py-3">
        {found.state === 'impossible'
          ? 'These picks cannot all happen at this spread. Change one of them.'
          : 'Too few past games ended this way to say what comes with it. Try dropping one pick.'}
      </p>
    )
  }
  const { sides } = found
  const heading = { home: nickname(item.game.home_team), away: nickname(item.game.away_team), either: 'Either team' }
  return (
    <div className="mt-5 bg-white px-4 py-4 sm:px-5">
      <h4 className="font-display text-lg font-semibold leading-tight">What usually comes with that ending</h4>
      <p className="mt-1 max-w-prose text-sm text-soft">
        How often players in past NFL games that ended this way beat their own season average.
      </p>
      <table className="mt-3 w-full text-left text-[0.95rem]">
        <thead>
          <tr className="border-b border-rule align-bottom text-sm text-soft">
            <th scope="col" className="py-1.5 pr-3 font-normal">Player</th>
            {sides.map(({ side }) => (
              <th key={side} scope="col" className="py-1.5 pl-3 text-right font-semibold text-ink">{heading[side]}</th>
            ))}
            <th scope="col" className="whitespace-nowrap py-1.5 pl-3 text-right font-normal">Any game</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {sides[0].rows.map((row, index) => (
            <tr key={row.role} className="align-top">
              <th scope="row" className="py-2 pr-3 font-normal">{RIPPLE_LABELS[row.role]}</th>
              {sides.map(({ side, rows }) => (
                <td key={side} className="py-2 pl-3 text-right tabular-nums">
                  {rows[index].stands_out
                    ? <mark className="font-semibold">{percent(rows[index].rate)}</mark>
                    : percent(rows[index].rate)}
                  <span className="block whitespace-nowrap text-xs text-soft">of {rows[index].games.toLocaleString('en-US')}</span>
                </td>
              ))}
              <td className="py-2 pl-3 text-right tabular-nums text-soft">{percent(row.usual)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 max-w-prose text-sm text-soft">
        Highlighted numbers are at least 10 points from any game. From {RIPPLES_COVER}. This is history, not a
        prediction about these players, and sportsbooks already price these links in.
      </p>
    </div>
  )
}
