// Pressure lens: weak pass protection against a strong pass rush.
// "Pressure" is the share of pass plays where the quarterback is hit or sacked.
//
// The threshold comes from the 2021-24 distribution, not from results: worst ten
// in protection against best ten in rush happens in about 18% of games.
//
// Outcome rules, written down before looking at results:
//   pressure_cover  exactly one offense is in that spot -> the other team covers
//   pressure_under  either offense is in that spot      -> game_under
// Neither passed, so nothing is suggested. Wins in 2021-24, 2025-26, 2013-20:
//   pressure_cover  66 of 138, 26 of 58, 129 of 248
//   pressure_under  74 of 148, 24 of 62, 145 of 280
import type { Fact, Lens, LensInput, Metric, OutcomeId, Side } from '@/engine/contracts'
import { factsFor, nickname, noData, percent, rankText } from '@/engine/lenses/shared'
import type { TeamCode } from '@/lib/nfl/teams'

const TOP_TEN = 10
const BOTTOM_TEN = 23 // ranks 23 to 32
const MIN_GAMES = 3

type Matchup = {
  key: 'home' | 'away' // the offense
  offense: TeamCode
  defense: TeamCode
  allowed: Metric
  rush: Metric
  mismatch: boolean
}

function matchup(key: 'home' | 'away', offense: Side, defense: Side): Matchup | null {
  const allowed = offense.features?.off_pressure_allowed
  const rush = defense.features?.def_pressure
  if (!offense.features || !defense.features || !allowed || !rush) return null
  return {
    key,
    offense: offense.features.team,
    defense: defense.features.team,
    allowed,
    rush,
    mismatch: allowed.rank >= BOTTOM_TEN && rush.rank <= TOP_TEN,
  }
}

function matchups({ game }: LensInput): [home: Matchup, away: Matchup] | null {
  const enough = [game.home, game.away].every(side => (side.features?.games ?? 0) >= MIN_GAMES)
  const home = matchup('home', game.home, game.away)
  const away = matchup('away', game.away, game.home)
  return enough && home && away ? [home, away] : null
}

// Candidates for the backtest. None passed, so the lens suggests nothing.
export const PRESSURE_RULES: Record<string, (input: LensInput) => OutcomeId | null> = {
  pressure_cover: input => {
    const [home, away] = matchups(input) ?? []
    if (!home || !away || home.mismatch === away.mismatch) return null
    return home.mismatch ? 'away_cover' : 'home_cover'
  },
  pressure_under: input => (matchups(input)?.some(item => item.mismatch) ? 'game_under' : null),
}

const describe = ({ offense, defense, allowed, rush }: Matchup): string =>
  `The ${nickname(offense)}' quarterback is hit or sacked on ${percent(allowed.value)} of pass plays, `
  + `${rankText(allowed)} at avoiding it. The ${nickname(defense)} hit or sack the other quarterback on `
  + `${percent(rush.value)}, ${rankText(rush)}.`

function factsOf({ key, offense, defense, allowed, rush }: Matchup): Fact[] {
  const fact = factsFor('pressure')
  const other = key === 'home' ? 'away' : 'home'
  const protection = { subject: `${nickname(offense)} offense`, team: offense, source: 'pbp' }
  const passRush = { subject: `${nickname(defense)} defense`, team: defense, source: 'pbp' }
  return [
    fact(`${key}_allowed`, { ...protection, measure: 'share of pass plays where its quarterback is hit or sacked', text: percent(allowed.value) }),
    fact(`${key}_allowed_rank`, { ...protection, measure: 'rank in keeping its quarterback from being hit or sacked', text: rankText(allowed) }),
    fact(`${other}_rush`, { ...passRush, measure: 'share of pass plays where it hits or sacks the quarterback', text: percent(rush.value) }),
    fact(`${other}_rush_rank`, { ...passRush, measure: 'rank in hitting or sacking the quarterback', text: rankText(rush) }),
  ]
}

function quarterbackCaveat(side: Side, team: TeamCode): string[] {
  const { quarterback } = side
  if (!quarterback) return []
  const name = nickname(team)
  if (quarterback.report_status === 'out' || quarterback.report_status === 'doubtful') {
    return [`${quarterback.name}, the ${name}' listed starter at quarterback, is ${quarterback.report_status}. A different quarterback may handle pressure differently.`]
  }
  return quarterback.changed || quarterback.share < 0.5
    ? [`The ${name}' numbers mostly come from games with other quarterbacks, not ${quarterback.name}.`]
    : []
}

export const pressure: Lens = input => {
  const pair = matchups(input)
  if (!pair) return noData('pressure', 'There are not enough games this season to compare pass rush and protection.')

  // Clearest mismatch first.
  const gap = ({ allowed, rush }: Matchup) => rush.z - allowed.z
  const ordered = [...pair].sort((a, b) => Number(b.mismatch) - Number(a.mismatch) || gap(b) - gap(a))
  const mismatches = ordered.filter(item => item.mismatch)
  const { home, away } = input.game
  return {
    lens_id: 'pressure',
    state: mismatches.length ? 'material' : 'quiet',
    headline: mismatches.length === 0
      ? 'Neither pass rush has a clear edge.'
      : mismatches.length === 1
        ? `The ${nickname(mismatches[0].defense)} pass rush has a clear edge on the ${nickname(mismatches[0].offense)}' protection.`
        : 'Both pass rushes have a clear edge on the protection in front of them.',
    detail: (mismatches.length ? mismatches : ordered).map(describe).join(' '),
    facts: ordered.flatMap(factsOf),
    caveats: [...quarterbackCaveat(home, input.game.game.home_team), ...quarterbackCaveat(away, input.game.game.away_team)],
    suggested_outcome: null,
  }
}
