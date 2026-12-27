// Big plays lens: an offense that completes long passes against a defense that allows them.
// A long pass is a completion of 20 or more yards, counted per pass play.
//
// The cutoff comes from how often the lens fired in 2021-24, not from results. It was
// set at top eight against bottom eight while long runs were part of the lens. Runs of
// 15+ yards then failed the backtest and were dropped; the cutoff was not chosen again.
// Results are in backtest/RESULTS.md. No outcome is suggested.
import type { Fact, Lens, LensInput, Metric } from '@/engine/contracts'
import { factsFor, nickname, noData, percent, quarterbackCaveat, rankText } from '@/engine/lenses/shared'
import { trackRecord, type Claims } from '@/engine/lenses/track'
import type { TeamCode } from '@/lib/nfl/teams'

const TOP = 8
const BOTTOM = 25 // ranks 25 to 32
const MIN_GAMES = 3

type Matchup = { key: 'home' | 'away'; offense: TeamCode; defense: TeamCode; makes: Metric; allows: Metric; match: boolean }

function matchups({ game }: LensInput): Matchup[] | null {
  const pair = (['away', 'home'] as const).flatMap((key): Matchup[] => {
    const offense = game[key].features
    const defense = game[key === 'home' ? 'away' : 'home'].features
    const makes = offense?.off_big_pass
    const allows = defense?.def_big_pass
    if (!offense || !defense || !makes || !allows || Math.min(offense.games, defense.games) < MIN_GAMES) return []
    return [{ key, offense: offense.team, defense: defense.team, makes, allows, match: makes.rank <= TOP && allows.rank >= BOTTOM }]
  })
  return pair.length === 2 ? pair : null
}

export const bigplaysClaims: Claims = input =>
  (matchups(input) ?? []).filter(item => item.match).map(item => ({ id: 'big_pass', offense: item.key }))

const describe = ({ offense, defense, makes, allows }: Matchup): string =>
  `The ${nickname(offense)} complete a pass of 20 or more yards on ${percent(makes.value)} of pass plays (${rankText(makes)}).`
  + ` The ${nickname(defense)} allow one on ${percent(allows.value)} (${rankText(allows)} at preventing them).`

function factsOf({ key, offense, defense, makes, allows }: Matchup): Fact[] {
  const fact = factsFor('bigplays')
  const other = key === 'home' ? 'away' : 'home'
  return [
    fact(`${key}_makes`, { subject: `${nickname(offense)} offense`, measure: 'long passes completed', text: `${rankText(makes)} in passes of 20 or more yards`, value: `${percent(makes.value)} of pass plays`, team: offense, source: 'pbp' }),
    fact(`${other}_allows`, { subject: `${nickname(defense)} defense`, measure: 'long passes allowed', text: `${rankText(allows)} at preventing passes of 20 or more yards`, value: `${percent(allows.value)} of pass plays`, team: defense, source: 'pbp' }),
  ]
}

export const bigplays: Lens = input => {
  const pair = matchups(input)
  if (!pair) return noData('bigplays', 'There are no long-pass numbers for both teams yet.')
  const found = pair.filter(item => item.match)
  return {
    lens_id: 'bigplays',
    state: found.length ? 'material' : 'quiet',
    headline: found.length === 0
      ? 'Neither matchup points to an unusual number of long passes.'
      : found.length === 1
        ? `The ${nickname(found[0].offense)} hit long passes, and the ${nickname(found[0].defense)} give them up.`
        : 'Both offenses hit long passes, and both defenses give them up.',
    detail: (found.length ? found : pair).map(describe).join(' '),
    facts: [...found, ...pair.filter(item => !item.match)].flatMap(factsOf),
    caveats: found.length ? [
      'Long passes are rare, so one game can easily go the other way.',
      ...found.flatMap(item => quarterbackCaveat(input.game[item.key], item.offense)),
    ] : [],
    track_record: trackRecord(bigplaysClaims(input)),
  }
}
