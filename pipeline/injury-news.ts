import type { WeekGame } from '@/engine/contracts'
import { getTeamDisplayName, type TeamCode } from '@/lib/nfl/teams'

// When a missing lead back's status last changed, from ESPN. The game report carries no
// dates. ESPN's feed is undocumented, so it only ever adds a date: it never decides who
// is out, and everything works without it.

const URL = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/injuries'
const AWAY = new Set(['Out', 'Doubtful', 'Injured Reserve'])

const key = (team: string, player: string) =>
  `${team} ${player.toLowerCase().replace(/ (jr|sr|ii+|iv|v)\.?$/, '').replace(/[^a-z]/g, '')}`

type Entry = { status?: unknown; date?: unknown; athlete?: { displayName?: unknown } }

/** Team and player to the time of the latest update, for players ESPN also has as out. */
export function parseInjuryNews(body: unknown): Map<string, string> {
  const dates = new Map<string, string>()
  const teams = (body as { injuries?: unknown } | null)?.injuries
  if (!Array.isArray(teams)) throw new Error('ESPN sent no injury list')
  for (const { displayName, injuries } of teams as { displayName?: unknown; injuries?: Entry[] }[]) {
    for (const { status, date, athlete } of Array.isArray(injuries) ? injuries : []) {
      const time = typeof date === 'string' ? Date.parse(date) : Number.NaN
      if (!AWAY.has(String(status)) || Number.isNaN(time) || typeof athlete?.displayName !== 'string') continue
      dates.set(key(String(displayName), athlete.displayName), new Date(time).toISOString())
    }
  }
  return dates
}

export async function fetchInjuryNews(fetcher: typeof fetch = fetch): Promise<Map<string, string>> {
  try {
    const response = await fetcher(URL, { signal: AbortSignal.timeout(15_000) })
    if (!response.ok) throw new Error(`ESPN answered ${response.status}`)
    return parseInjuryNews(await response.json())
  } catch (error) {
    console.warn(`Injury dates left out: ${error instanceof Error ? error.message : error}`)
    return new Map()
  }
}

export function addInjuryDates(games: WeekGame[], dates: Map<string, string>): WeekGame[] {
  const dated = (side: WeekGame['home'], team: TeamCode) => {
    const back = side.lead_back
    const updated = back && ['out', 'doubtful', 'reserve'].includes(back.status) && dates.get(key(getTeamDisplayName(team), back.player))
    return updated ? { ...side, lead_back: { ...back, updated_at: updated } } : side
  }
  return games.map(item => ({ ...item, home: dated(item.home, item.game.home_team), away: dated(item.away, item.game.away_team) }))
}
