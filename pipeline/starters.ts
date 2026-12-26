import { getTeamDisplayName, type TeamCode } from '@/lib/nfl/teams'
import type { ScheduledGame } from '@/pipeline/assemble'

// Starters set by hand when nflverse still names someone else. Each entry covers
// one team in one week, so it cannot leak into the next game. `id` is the
// player's nflverse (GSIS) id. Add one only when the start is confirmed.
type ConfirmedStarter = { season: number; week: number; team: TeamCode; id: string; name: string }

export const CONFIRMED_STARTERS: ConfirmedStarter[] = [
  { season: 2026, week: 16, team: 'PHI', id: '00-0038400', name: 'Tanner McKee' },
  { season: 2026, week: 16, team: 'ARI', id: '00-0041561', name: 'Carson Beck' },
  { season: 2026, week: 16, team: 'MIA', id: '00-0038128', name: 'Malik Willis' },
]

export function applyConfirmedStarters<T extends ScheduledGame>(
  games: T[], season: number, week: number, confirmed: readonly ConfirmedStarter[] = CONFIRMED_STARTERS,
): T[] {
  return games.map(game => confirmed.reduce((current, entry) => {
    const key = entry.team === game.home ? 'homeStarter' : entry.team === game.away ? 'awayStarter' : null
    if (!key || entry.season !== season || entry.week !== week || current[key]?.id === entry.id) return current
    const team = getTeamDisplayName(entry.team).split(' ').at(-1)
    const listed = current[key]?.name
    return {
      ...current,
      [key]: { id: entry.id, name: entry.name },
      notes: [...current.notes, `We set ${entry.name} as the ${team} starter by hand.${listed ? ` Our data source still lists ${listed}.` : ''}`],
    }
  }, game))
}
