import type { LensInput, OutcomeId, TeamFeatures, WeekGame } from '@/engine/contracts'
import type { TeamCode } from '@/lib/nfl/teams'
import { factsFor, nickname, noData, ordinal, type Lens, type Metric } from '@/engine/lenses/shared'

// Expected play volume, as plays above or below a typical game this season.
// Weights are a least-squares fit of actual play counts on the 2021-24 regular
// season (backtest/pace-fit.ts). No scores or betting lines went into them.
export const PACE_WEIGHTS = { tempo: 0.31, pass: 0.61, plays: 0.97 }
// Fixed on the 2021-24 regular season only. See backtest/RESULTS.md.
export const PACE_MATERIAL_PLAYS = 2.5
const MIN_GAMES = 3

type PaceFeatures = { tempo: Metric; pass: Metric; plays: Metric; games: number }

function paceFeatures(features: TeamFeatures | null): PaceFeatures | null {
  if (!features?.neutral_seconds_per_play || !features.pass_rate_over_expected || !features.plays_per_game) return null
  return {
    tempo: features.neutral_seconds_per_play,
    pass: features.pass_rate_over_expected,
    plays: features.plays_per_game,
    games: features.games,
  }
}

// Sums over both teams of each z-score; the inputs to the fit.
export function paceInputs(game: WeekGame): { tempo: number; pass: number; plays: number } | null {
  const home = paceFeatures(game.home.features)
  const away = paceFeatures(game.away.features)
  if (!home || !away) return null
  return {
    tempo: home.tempo.z + away.tempo.z,
    pass: home.pass.z + away.pass.z,
    plays: home.plays.z + away.plays.z,
  }
}

export function expectedExtraPlays(game: WeekGame): number | null {
  const inputs = paceInputs(game)
  return inputs && PACE_WEIGHTS.tempo * inputs.tempo + PACE_WEIGHTS.pass * inputs.pass + PACE_WEIGHTS.plays * inputs.plays
}

// +1 for a material number of extra plays, -1 for fewer, 0 otherwise.
function materialPace(game: WeekGame): -1 | 0 | 1 {
  const extra = expectedExtraPlays(game)
  const enoughGames = [game.home, game.away].every(side => (side.features?.games ?? 0) >= MIN_GAMES)
  if (extra === null || !enoughGames || Math.abs(extra) < PACE_MATERIAL_PLAYS) return 0
  return extra > 0 ? 1 : -1
}

// Rules tried in the backtest. Neither passed, so the lens suggests nothing.
export const PACE_RULES: Record<string, (input: LensInput) => OutcomeId | null> = {
  pace_over: ({ game }) => (materialPace(game) > 0 ? 'game_over' : null),
  pace_under: ({ game }) => (materialPace(game) < 0 ? 'game_under' : null),
}

export const pace: Lens = ({ game }) => {
  const teams = [
    { key: 'away', code: game.game.away_team, side: game.away },
    { key: 'home', code: game.game.home_team, side: game.home },
  ].map(team => ({ ...team, name: nickname(team.code as TeamCode), numbers: paceFeatures(team.side.features) }))
  const extra = expectedExtraPlays(game)
  if (extra === null) {
    const missing = teams.filter(team => !team.numbers).map(team => team.name)
    return noData('pace', `There are no tempo numbers yet this season for the ${missing.join(' or the ')}.`)
  }

  const fact = factsFor('pace')
  const known = teams.map(team => ({ ...team, numbers: team.numbers! }))
  const size = Math.round(Math.abs(extra))
  const volume = size === 0
    ? 'about as many plays as a typical game'
    : `about ${size} ${extra > 0 ? 'more' : 'fewer'} ${size === 1 ? 'play' : 'plays'} than a typical game`
  const facts = [fact('expected_plays', {
    subject: `${known[0].name} and ${known[1].name} combined`, measure: 'expected plays compared with a typical game this season',
    text: volume, team: null, source: 'pbp',
  })]
  const describe = (team: (typeof known)[number]) => {
    const { tempo, pass, plays } = team.numbers
    const clock = `${tempo.value.toFixed(1)} seconds between snaps`
    const speed = standing(tempo.rank, 'fastest', 'slowest', 'tempo')
    const tendency = standing(pass.rank, 'most pass-heavy', 'most run-heavy', 'how often they pass')
    const count = `${Math.round(plays.value)} plays`
    facts.push(
      fact(`${team.key}_tempo`, {
        subject: `${team.name} offense`, measure: 'time between snaps while the game is close', text: clock, team: team.code, source: 'pbp',
      }),
      fact(`${team.key}_tempo_rank`, {
        subject: `${team.name} offense`, measure: 'league rank in tempo while the game is close', text: speed, team: team.code, source: 'pbp',
      }),
      fact(`${team.key}_pass_tendency`, {
        subject: `${team.name} offense`, measure: 'league rank in passing more or less than the situation calls for', text: tendency, team: team.code, source: 'pbp',
      }),
      fact(`${team.key}_game_plays`, {
        subject: `${team.name} games`, measure: 'average plays per game, both teams combined', text: count, team: team.code, source: 'pbp',
      }),
    )
    return `The ${team.name} are ${speed} (${clock} in close games) and ${tendency}; their games average ${count}.`
  }
  const detail = known.map(describe).join(' ')

  const caveats = known.flatMap(({ name, side, numbers }) => {
    const quarterback = side.quarterback
    return [
      numbers.games < MIN_GAMES ? `The ${name} have played too few games for these ranks to mean much.` : null,
      quarterback?.report_status === 'out' || quarterback?.report_status === 'doubtful'
        ? `${quarterback.name} is listed as ${quarterback.report_status}, and the ${name} may play at a different speed without him.` : null,
      quarterback?.changed ? `${quarterback.name} did not start the ${name}' last game, so their tempo may change.` : null,
    ].filter((text): text is string => text !== null)
  })
  const material = materialPace(game) !== 0
  return {
    lens_id: 'pace',
    state: material ? 'material' : 'quiet',
    headline: material
      ? `Expect a ${extra > 0 ? 'busier' : 'slower'} game: ${volume}.`
      : `Nothing unusual about the pace: ${volume}.`,
    detail,
    facts,
    caveats,
    suggested_outcome: null,
  }
}

// Rank 1 is the top of the scale and 32 the bottom; the middle gets no false precision.
function standing(rank: number, top: string, bottom: string, scale: string): string {
  if (rank > 12 && rank < 21) return `middle of the pack in ${scale}`
  const place = rank <= 12 ? rank : 33 - rank
  return `the ${place === 1 ? '' : `${ordinal(place)}-`}${rank <= 12 ? top : bottom} offense in the league`
}
