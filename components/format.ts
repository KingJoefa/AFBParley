import type { OutcomeId, WeekGame } from '@/engine/contracts'
import { getTeamDisplayName, type TeamCode } from '@/lib/nfl/teams'

const eastern = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', ...options })
const DAY = eastern({ weekday: 'long', month: 'short', day: 'numeric' })
const TIME = eastern({ hour: 'numeric', minute: '2-digit' })
const STAMP = eastern({ weekday: 'short', hour: 'numeric', minute: '2-digit' })

// "Philadelphia Eagles" -> "Eagles". Every nickname is the last word.
export const nickname = (team: TeamCode) => getTeamDisplayName(team).split(' ').at(-1)!
export const city = (team: TeamCode) => getTeamDisplayName(team).split(' ').slice(0, -1).join(' ')

export const day = (iso: string) => DAY.format(new Date(iso))
export const kickoffTime = (item: WeekGame) =>
  item.kickoff_tbd ? 'Time TBD' : `${TIME.format(new Date(item.game.kickoff))} ET`
export function statusText(item: WeekGame): string {
  switch (item.game.status) {
    case 'final': return 'Final'
    case 'live': return 'In progress'
    case 'postponed': return 'Postponed'
    case 'canceled': return 'Canceled'
    default: return kickoffTime(item)
  }
}
export const stamp = (iso: string) => `${STAMP.format(new Date(iso))} ET`

export function spreadText({ game, line }: WeekGame): string | null {
  if (!line) return null
  if (line.home_spread === 0) return 'Pick ’em'
  const favorite = line.home_spread < 0 ? game.home_team : game.away_team
  return `${nickname(favorite)} −${Math.abs(line.home_spread)}`
}

export function ageText(hours: number): string {
  if (hours < 1) return 'less than an hour ago'
  if (hours < 48) return `${Math.round(hours)} hour${Math.round(hours) === 1 ? '' : 's'} ago`
  return `${Math.round(hours / 24)} days ago`
}

export function outcomeText(id: OutcomeId, { game, line }: WeekGame): string {
  const home = nickname(game.home_team)
  const away = nickname(game.away_team)
  switch (id) {
    case 'home_win': return `${home} win`
    case 'away_win': return `${away} win`
    case 'home_cover': return `${home} cover`
    case 'away_cover': return `${away} cover`
    case 'game_over': return `Over ${line?.total ?? ''}`.trim()
    case 'game_under': return `Under ${line?.total ?? ''}`.trim()
    case 'blowout': return 'Blowout, 14 or more'
    case 'one_score': return 'One-score game'
  }
}
