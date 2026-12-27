// Play calling lens: an offense that likes to throw against a defense teams throw on.
// Both are measured against what down, distance and score call for.
//
// The cutoff comes from how often it fires in 2021-24, not from results: top ten
// against top ten happens in about 17% of games. How often the offense then does pass
// more is in backtest/RESULTS.md. No outcome is suggested.
import type { Fact, Lens, LensInput, Metric } from '@/engine/contracts'
import { factsFor, howOften, nickname, noData, percent, quarterbackCaveat } from '@/engine/lenses/shared'
import { trackRecord, type Claims } from '@/engine/lenses/track'
import type { TeamCode } from '@/lib/nfl/teams'

const TOP = 10
const MIN_GAMES = 3

type Matchup = { key: 'home' | 'away'; offense: TeamCode; defense: TeamCode; habit: Metric; draws: Metric; match: boolean }

function matchups({ game }: LensInput): Matchup[] | null {
  const pair = (['away', 'home'] as const).flatMap((key): Matchup[] => {
    const offense = game[key].features
    const defense = game[key === 'home' ? 'away' : 'home'].features
    const habit = offense?.pass_rate_over_expected
    const draws = defense?.def_pass_lean
    if (!offense || !defense || !habit || !draws || Math.min(offense.games, defense.games) < MIN_GAMES) return []
    return [{ key, offense: offense.team, defense: defense.team, habit, draws, match: habit.rank <= TOP && draws.rank <= TOP }]
  })
  return pair.length === 2 ? pair : null
}

export const playcallingClaims: Claims = input =>
  (matchups(input) ?? []).filter(item => item.match).map(item => ({ id: 'pass_lean', offense: item.key }))

// "4 percentage points more often than the situation calls for"
function lean({ value }: Metric): string {
  const points = percent(Math.abs(value)).replace('%', '')
  if (points === '0') return 'about as often as the situation calls for'
  return `${points} percentage ${points === '1' ? 'point' : 'points'} ${value > 0 ? 'more' : 'less'} often than the situation calls for`
}

const describe = ({ offense, defense, habit, draws }: Matchup): string =>
  `The ${nickname(offense)} pass ${lean(habit)}, ${howOften(habit)}.`
  + ` Teams facing the ${nickname(defense)} pass ${lean(draws)}, ${howOften(draws)}.`

// The rank goes in the sentence and the points beside it, because the rank is what a reader can judge.
function telling(metric: Metric): Pick<Fact, 'text' | 'value'> {
  const [points, rest] = lean(metric).split(/ (?=more|less)/)
  return rest ? { text: `${rest}, ${howOften(metric)}`, value: `by ${points}` } : { text: `${points}, ${howOften(metric)}` }
}

function factsOf({ key, offense, defense, habit, draws }: Matchup): Fact[] {
  const fact = factsFor('playcalling')
  const other = key === 'home' ? 'away' : 'home'
  return [
    fact(`${key}_habit`, { subject: `${nickname(offense)} offense`, measure: 'how often it passes', ...telling(habit), team: offense, source: 'pbp' }),
    fact(`${other}_draws`, { subject: `${nickname(defense)} defense`, measure: 'how often opponents pass against it', ...telling(draws), team: defense, source: 'pbp' }),
  ]
}

export const playcalling: Lens = input => {
  const pair = matchups(input)
  if (!pair) return noData('playcalling', 'There are no play-calling numbers for both teams yet.')
  const found = pair.filter(item => item.match)
  return {
    lens_id: 'playcalling',
    state: found.length ? 'material' : 'quiet',
    headline: found.length === 0
      ? 'Neither matchup points to an unusual amount of passing.'
      : found.length === 1
        ? `The ${nickname(found[0].offense)} like to throw, and the ${nickname(found[0].defense)} are a team opponents throw on.`
        : 'Both offenses like to throw, and both defenses are teams opponents throw on.',
    detail: (found.length ? found : pair).map(describe).join(' '),
    facts: [...found, ...pair.filter(item => !item.match)].flatMap(factsOf),
    caveats: found.length ? [
      'A big lead changes this: teams that are well ahead run more.',
      ...found.flatMap(item => quarterbackCaveat(input.game[item.key], item.offense)),
    ] : [],
    track_record: trackRecord(playcallingClaims(input)),
  }
}
