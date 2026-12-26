// Blitz lens: a defense that sends extra rushers far more than most.
// Counted by FTN's charters, who follow each game within about two days.
//
// Only the defense matters here: how often an offense has been blitzed says little about
// the next game. The cutoff comes from how often it fires in 2022-24, not from results:
// a top-four team is in about 25% of games. How often it comes true is in
// backtest/RESULTS.md. No outcome is suggested.
//
// It must never say a quarterback is good or bad against the blitz. That does not
// repeat from one half of a season to the other (docs/ANGLE_ENGINE.md, section 4).
import type { Fact, Lens, LensInput, Metric } from '@/engine/contracts'
import { factsFor, howOften, nickname, noData, percent } from '@/engine/lenses/shared'
import { trackRecord, type Claims } from '@/engine/lenses/track'
import type { TeamCode } from '@/lib/nfl/teams'

const TOP = 4
const MIN_GAMES = 3

type Defense = { key: 'home' | 'away'; team: TeamCode; rate: Metric; heavy: boolean }

function defenses({ game }: LensInput): Defense[] | null {
  const pair = (['away', 'home'] as const).flatMap((key): Defense[] => {
    const features = game[key].features
    const rate = features?.def_blitz
    if (!features || !rate || features.games < MIN_GAMES) return []
    return [{ key, team: features.team, rate, heavy: rate.rank <= TOP }]
  })
  return pair.length === 2 ? pair : null
}

export const blitzClaims: Claims = input => (defenses(input) ?? []).filter(item => item.heavy)
  .map(item => ({ id: 'blitz', offense: item.key === 'home' ? 'away' : 'home' }))

const describe = ({ team, rate }: Defense) => `The ${nickname(team)} blitz on ${percent(rate.value)} of pass plays, ${howOften(rate)}.`

function factsOf({ key, team, rate }: Defense): Fact[] {
  return [factsFor('blitz')(`${key}_rate`, {
    subject: `${nickname(team)} defense`, measure: 'how often it blitzes', text: `${percent(rate.value)} of pass plays`, value: howOften(rate), team, source: 'ftn',
  })]
}

export const blitz: Lens = input => {
  const pair = defenses(input)
  if (!pair) return noData('blitz', 'There are no blitz counts for both teams yet.')
  const ordered = [...pair].sort((a, b) => a.rate.rank - b.rate.rank)
  const heavy = ordered.filter(item => item.heavy)
  return {
    lens_id: 'blitz',
    state: heavy.length ? 'material' : 'quiet',
    headline: heavy.length === 0
      ? 'Neither defense is among the heaviest blitzers.'
      : heavy.length === 1
        ? `Expect extra rushers from the ${nickname(heavy[0].team)}, one of the heaviest blitzing defenses.`
        : 'Expect extra rushers from both sides: these are two of the heaviest blitzing defenses.',
    detail: ordered.map(describe).join(' '),
    facts: ordered.flatMap(factsOf),
    caveats: heavy.length ? ['This says how often they blitz, not how well the offense will handle it.'] : [],
    track_record: trackRecord(blitzClaims(input)),
  }
}
