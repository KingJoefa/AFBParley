import { WeekFileSchema, type WeekFile, type WeekGame } from '@/engine/contracts'
import { finalRegularWeek } from '@/pipeline/features'

const MAX_POSTSEASON_GAMES = [6, 4, 2, 1]
// By now every team has played at least once, so missing numbers mean broken data.
const FEATURES_REQUIRED_FROM_WEEK = 3

// Everything that must hold before a file replaces the published one. Returns
// plain reasons; empty means it is safe to publish.
export function findProblems(file: WeekFile): string[] {
  const parsed = WeekFileSchema.safeParse(file)
  if (!parsed.success) {
    return parsed.error.issues.slice(0, 10).map(issue => `Does not match the contract at ${issue.path.join('.')}: ${issue.message}`)
  }
  const problems: string[] = []
  const { season, week, games } = file
  const round = week - finalRegularWeek(season)
  const [least, most] = round > 0 ? [1, MAX_POSTSEASON_GAMES[round - 1] ?? 0] : [12, 16]
  if (games.length < least || games.length > most) {
    problems.push(`${file.round} has ${games.length} games; expected ${least} to ${most}`)
  }
  const teams = games.flatMap(item => [item.game.home_team, item.game.away_team])
  const repeated = teams.filter((team, index) => teams.indexOf(team) !== index)
  if (repeated.length) problems.push(`Teams listed twice: ${repeated.join(', ')}`)

  for (const item of games) {
    const id = item.game.game_id
    if (item.game.season !== season || item.game.week !== week) problems.push(`${id} belongs to another week`)
    const sides = [item.home, item.away]
    const gaps = [item.line, item.venue, ...sides.flatMap(side => [side.features, side.quarterback, side.injury_report || null])]
      .filter(value => value === null).length
    if (gaps > 0 && !item.notes.length) problems.push(`${id} has missing data and does not say why`)
    for (const side of sides) {
      if (!side.features) {
        if (week >= FEATURES_REQUIRED_FROM_WEEK) problems.push(`${id} has a team with no season numbers`)
        continue
      }
      if (side.features.through_week >= week) problems.push(`${id} uses plays from its own week or later`)
      if (!side.features.off_epa || !side.features.def_epa) problems.push(`${id} has a team with no efficiency numbers`)
    }
  }
  return problems
}

// Which of two valid files should stay published.
export function compareWithPrevious(next: WeekFile, previous: WeekFile): { publish: true } | { publish: false; reason: string } {
  const position = (file: WeekFile) => file.season * 100 + file.week
  if (position(next) < position(previous)) {
    return { publish: false, reason: `${next.round} (${next.season}) is older than the published ${previous.round} (${previous.season})` }
  }
  if (position(next) === position(previous) && next.games.length < previous.games.length) {
    return { publish: false, reason: `only ${next.games.length} games, but the published file has ${previous.games.length}` }
  }
  return { publish: true }
}

// The parts worth a history copy: no timestamps, no source bookkeeping, and
// averages rounded because their last digits vary from run to run.
export function substance(input: WeekFile): string {
  const file = WeekFileSchema.parse(input) // same key order whether built or read back
  const games = file.games.map((item: WeekGame) => ({
    ...item,
    line: item.line && { home_spread: item.line.home_spread, total: item.line.total },
    home: { ...item.home, injuries: [...item.home.injuries].sort((a, b) => a.player.localeCompare(b.player)) },
    away: { ...item.away, injuries: [...item.away.injuries].sort((a, b) => a.player.localeCompare(b.player)) },
  }))
  return JSON.stringify({ season: file.season, week: file.week, games }, (_, value: unknown) =>
    typeof value === 'number' ? Math.round(value * 1e4) / 1e4 : value)
}
