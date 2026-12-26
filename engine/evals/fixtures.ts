import week from '@/engine/sample-week.json'
import { WeekFileSchema, type Fact, type Finding, type LensId, type WeekGame } from '@/engine/contracts'
import { teamNickname } from '@/engine/story'
import type { TeamCode } from '@/lib/nfl/teams'

// Findings for evaluating the story step, built by hand from the real Week 16
// file so they do not move when a lens rule changes. States are set by the
// caller, not by any rule. The forecasts below are invented for testing.

export const SAMPLE_WEEK = WeekFileSchema.parse(week)

export function sampleGame(matchup: string): WeekGame {
  const game = SAMPLE_WEEK.games.find(entry => entry.game.game_id.endsWith(matchup))
  if (!game) throw new Error(`${matchup} is not in the sample week`)
  return game
}

export function ordinal(value: number): string {
  const tail = value % 100
  const suffix = tail >= 11 && tail <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[value % 10] ?? 'th'
  return `${value}${suffix}`
}

const SIDES = ['home', 'away'] as const

const finding = (lens_id: LensId, facts: Fact[]): Finding => ({
  lens_id, state: facts.length ? 'material' : 'no_data', facts,
  headline: 'Fixture headline.', detail: 'Fixture detail.', caveats: [],
})

function perSide(game: WeekGame, build: (side: 'home' | 'away', team: TeamCode, name: string) => (Fact | null)[]): Fact[] {
  return SIDES.flatMap(side => {
    const team = side === 'home' ? game.game.home_team : game.game.away_team
    return build(side, team, teamNickname(team)).filter((fact): fact is Fact => fact !== null)
  })
}

export function fixtureFindings(game: WeekGame, lenses: readonly LensId[]): Finding[] {
  const fact = (id: string, team: TeamCode | null, label: string, text: string | null | undefined): Fact | null =>
    text ? { id, team, label, text, source_id: id.startsWith('weather') ? 'nws' : 'nflverse' } : null
  const rank = (metric: { rank: number } | null | undefined) => metric ? `${ordinal(metric.rank)} in the league` : null
  const often = (metric: { value: number } | null | undefined) => metric
    ? `${Math.round(Math.abs(metric.value) * 100)} percentage points ${metric.value < 0 ? 'less' : 'more'} often than the situation calls for` : null
  const share = (metric: { value: number } | null | undefined) => metric ? `${Math.round(metric.value * 100)}% of dropbacks` : null

  const build: Record<LensId, () => Finding> = {
    efficiency: () => finding('efficiency', perSide(game, (side, team, name) => [
      fact(`efficiency_${side}_off_rank`, team, `${name} offense, rank in EPA per play`, rank(game[side].features?.off_epa)),
      fact(`efficiency_${side}_def_rank`, team, `${name} defense, rank in EPA per play allowed`, rank(game[side].features?.def_epa)),
      game[side].quarterback?.changed
        ? fact(`efficiency_${side}_qb`, team, `${name} expected starting quarterback, a change from the last game`, game[side].quarterback?.name)
        : null,
    ])),
    pressure: () => finding('pressure', perSide(game, (side, team, name) => [
      fact(`pressure_${side}_rush`, team, `${name} defense, share of dropbacks where it hits or sacks the quarterback`, share(game[side].features?.def_pressure)),
      fact(`pressure_${side}_allowed`, team, `${name} offense, share of dropbacks where its quarterback is hit or sacked`, share(game[side].features?.off_pressure_allowed)),
    ])),
    pace: () => finding('pace', perSide(game, (side, team, name) => {
      const seconds = game[side].features?.neutral_seconds_per_play
      return [fact(`pace_${side}_tempo`, team, `${name} offense, seconds between snaps in neutral situations`, seconds ? `${seconds.value.toFixed(1)} seconds` : null)]
    })),
    injuries: () => finding('injuries', perSide(game, (side, team, name) => {
      const first = game[side].injuries.find(entry => entry.status === 'out')
      if (!first) return []
      return [
        fact(`injuries_${side}_name`, team, `${name} ${first.position} listed out`, first.player),
        fact(`injuries_${side}_snaps`, team, `${name} ${first.position} listed out, share of ${first.unit} snaps played`, `${Math.round(first.snap_share * 100)}% of snaps`),
      ]
    })),
    playcalling: () => finding('playcalling', perSide(game, (side, team, name) => [
      fact(`playcalling_${side}_habit`, team, `${name} offense, how often it passes`, often(game[side].features?.pass_rate_over_expected)),
    ])),
    bigplays: () => finding('bigplays', perSide(game, (side, team, name) => [
      fact(`bigplays_${side}_makes`, team, `${name} offense, rank in passes of 20 or more yards`, rank(game[side].features?.off_big_pass)),
    ])),
    blitz: () => finding('blitz', perSide(game, (side, team, name) => [
      fact(`blitz_${side}_rate`, team, `${name} defense, how often it blitzes`, share(game[side].features?.def_blitz)),
    ])),
    roles: () => finding('roles', []),
    weather: () => finding('weather', game.venue?.roof === 'outdoor' ? [
      fact('weather_wind', null, 'Forecast wind at kickoff', '22 mph')!,
      fact('weather_temp', null, 'Forecast temperature at kickoff', '27°F')!,
    ] : []),
  }
  return lenses.map(lens => build[lens]())
}
