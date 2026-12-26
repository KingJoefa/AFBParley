import type { Side, WeekGame } from '@/engine/contracts'
import { createGameId, isKickoffTbd } from '@/lib/nfl/game'
import { getTeamDisplayName, type TeamCode } from '@/lib/nfl/teams'
import { computeFeatures, computeInjuries } from '@/pipeline/features'
import { computeLeadBacks } from '@/pipeline/lead-back'
import type { Store } from '@/pipeline/store'

type Starter = { id: string; name: string } | null

export type ScheduledGame = {
  away: TeamCode
  home: TeamCode
  kickoff: string
  neutral: boolean
  status: WeekGame['game']['status']
  venue: WeekGame['venue']
  venueName?: string
  line: WeekGame['line']
  awayStarter: Starter
  homeStarter: Starter
  awayRest: number | null
  homeRest: number | null
  notes: string[]
}

// Schedule plus features, as the lenses see it. The weekly job and the backtest
// both call this; only where the schedule comes from differs.
export async function assembleWeek(store: Store, params: {
  season: number
  week: number
  round: string
  games: ScheduledGame[]
}): Promise<WeekGame[]> {
  const { season, week, round } = params
  const features = await computeFeatures(store, season, week)
  const { byTeam, reported, quarterbackStatus, likelyReplacement } = await computeInjuries(store, season, week)

  const leadBack = await computeLeadBacks(store, season, week)

  return params.games.map(item => {
    const notes = [...item.notes]
    // Both teams in a game file on the same day, so one filing means a silent
    // opponent has nobody listed.
    const filed = reported.has(item.away) || reported.has(item.home)
    const side = (team: TeamCode, starter: Starter, rest: number | null): Side => {
      const name = getTeamDisplayName(team)
      const teamFeatures = features.teams.get(team) ?? null
      const quarterback = starter
        ? features.quarterback(team, starter.id, starter.name, quarterbackStatus.get(starter.id))
        : null
      if (starter && quarterback && ['out', 'doubtful'].includes(quarterback.report_status)) {
        quarterback.likely_replacement = likelyReplacement(team, starter.name)
      }
      if (!teamFeatures) notes.push(`No plays recorded yet this season for the ${name}.`)
      if (!starter) notes.push(`No expected starting quarterback listed for the ${name}.`)
      return {
        features: teamFeatures,
        quarterback,
        injuries: byTeam.get(team) ?? [],
        injury_report: filed,
        ...(leadBack && { lead_back: leadBack(team) }),
        rest_days: rest,
      }
    }
    const away = side(item.away, item.awayStarter, item.awayRest)
    const home = side(item.home, item.homeStarter, item.homeRest)
    if (!filed) notes.push('Neither team has filed injury statuses for this game yet.')
    const kickoffTbd = isKickoffTbd(item.kickoff)
    if (kickoffTbd) notes.push('The league has not set a kickoff time.')
    if (!item.line) notes.push('No spread or total is available yet.')
    if (!item.venue) notes.push('The venue is not in our list, so weather is unavailable.')
    return {
      game: {
        game_id: createGameId({ season, week, awayTeam: item.away, homeTeam: item.home }),
        season,
        week,
        round,
        away_team: item.away,
        home_team: item.home,
        kickoff: item.kickoff,
        neutral_site: item.neutral,
        status: item.status,
        venue: item.venue?.name ?? item.venueName,
        display: `${getTeamDisplayName(item.away)} ${item.neutral ? 'vs' : '@'} ${getTeamDisplayName(item.home)}`,
      },
      kickoff_tbd: kickoffTbd,
      venue: item.venue,
      line: item.line,
      home,
      away,
      notes,
    }
  })
}
