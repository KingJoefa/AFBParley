import { nickname } from '@/components/format'
import type { OutcomeId, WeekGame } from '@/engine/contracts'
import { RIPPLES_COVER, RIPPLE_LABELS, moved, ripples, type RippleRow } from '@/engine/ripples'

const percent = (value: number) => `${Math.round(value * 100)}%`

function Moved({ label, rows }: { label: string; rows: RippleRow[] }) {
  if (!rows.length) return null
  return (
    <>
      <p className="mt-2 text-sm text-soft">{label}</p>
      <ul>
        {rows.map(row => (
          <li key={row.role} className="mt-0.5">
            {RIPPLE_LABELS[row.role]}: <mark className="font-semibold tabular-nums">{percent(row.rate)}</mark>
            <span className="text-sm tabular-nums text-soft"> usually {percent(row.usual)}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

// The live region is always on the page, so a screen reader hears each new result.
export default function Ripples(props: { item: WeekGame; outcomes: OutcomeId[] }) {
  return <div aria-live="polite"><Result {...props} /></div>
}

function Result({ item, outcomes }: { item: WeekGame; outcomes: OutcomeId[] }) {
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
      <div className={`mt-3 grid gap-x-8 gap-y-4 ${sides.length > 1 ? 'sm:grid-cols-2' : ''}`}>
        {sides.map(({ side, rows }) => {
          const { more, less } = moved(rows)
          return (
            <div key={side}>
              <h5 className="border-b border-rule pb-1 font-semibold">{heading[side]}</h5>
              <Moved label="More often than usual" rows={more} />
              <Moved label="Less often than usual" rows={less} />
              {!more.length && !less.length && <p className="mt-2 text-soft">About the same as any game.</p>}
            </div>
          )
        })}
      </div>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer py-1 text-soft underline underline-offset-2 hover:text-ink">All the numbers</summary>
        <div className="overflow-x-auto">
          <table className="mt-1 w-full text-left text-[0.95rem]">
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
        </div>
      </details>
      <p className="mt-3 max-w-prose text-sm text-soft">
        Highlighted numbers are at least 10 points from usual. From {RIPPLES_COVER}. This is history, not a
        prediction about these players, and sportsbooks already price these links in.
      </p>
    </div>
  )
}
