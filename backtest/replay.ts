import path from 'node:path'
import type { LensInput, Weather, WeekGame } from '@/engine/contracts'
import type { ClaimId } from '@/engine/lenses/track'
import type { TeamCode } from '@/lib/nfl/teams'
import { assembleWeek, type ScheduledGame } from '@/pipeline/assemble'
import { openStore, type Store } from '@/pipeline/store'

// Rebuilds past weeks exactly as the weekly job would, from earlier weeks only.
// Hindsight that remains, all of it in favor of the lenses:
//   starters  the quarterback who really started, not the one expected midweek
//   injuries  the final report, not the one on the day someone opens the app
//   weather   temperature and wind recorded at the stadium, not a forecast
//   lines     closing spread and total

export const FIRST_WEEK = 5
export const SEASONS = Array.from({ length: 14 }, (_, i) => 2013 + i)
const CACHE = path.resolve(process.cwd(), '.cache/nflverse')
const PLACEHOLDER = 'https://github.com/nflverse/nfldata'

export type Split = 'tune' | 'check' | 'untouched' | 'postseason'
export type Replayed = {
  input: LensInput
  split: Split
  home: number
  away: number
  plays: number // rushes and dropbacks by both teams in this game
  offense: Record<'home' | 'away', Happened>
  carries: Map<string, number> // share of the team's carries, by player
  value: Record<'home' | 'away', Value>
}
// What each offense did, in the same terms as the season numbers. Null when it cannot be counted.
export type Happened = Record<ClaimId, number | null>
// Points added per play by each offense, on every play and on pass plays.
export type Value = { all: number | null; pass: number | null }

type GameRow = {
  game_id: string; season: number; week: number; game_type: string; gameday: string; gametime: string | null
  away_team: string; home_team: string; away_score: number; home_score: number; location: string
  stadium: string; roof: string | null; home_spread: number | null; total_line: number | null
  temp: number | null; wind: number | null; away_rest: number | null; home_rest: number | null
  away_qb_id: string | null; home_qb_id: string | null; away_qb_name: string | null; home_qb_name: string | null
  plays: string
}

// Franchises that moved. Play-by-play already uses today's codes; the schedule,
// injury and snap files use the code of the time.
const moved = (column: string) =>
  `case ${column} when 'OAK' then 'LV' when 'SD' then 'LAC' when 'STL' then 'LAR' else ${column} end`

const ROUNDS: Record<string, string> = { WC: 'Wild Card', DIV: 'Divisional', CON: 'Conference Championship', SB: 'Super Bowl' }
const ROOFS: Record<string, NonNullable<WeekGame['venue']>['roof']> = {
  outdoors: 'outdoor', dome: 'enclosed', closed: 'retractable', open: 'retractable',
}

export const splitOf = (season: number, gameType: string): Split =>
  gameType !== 'REG' ? 'postseason' : season <= 2020 ? 'untouched' : season <= 2024 ? 'tune' : 'check'

function schedule(row: GameRow): ScheduledGame {
  const kickoff = `${row.gameday}T${row.gametime ?? '13:00'}:00-05:00`
  const starter = (id: string | null, name: string | null) => (id && name ? { id, name } : null)
  const roof = row.roof ? ROOFS[row.roof] : undefined
  return {
    away: row.away_team as TeamCode,
    home: row.home_team as TeamCode,
    kickoff,
    neutral: row.location === 'Neutral',
    status: 'scheduled',
    venue: roof ? { name: row.stadium, roof, latitude: 0, longitude: 0 } : null, // coordinates unused here
    line: row.home_spread === null || row.total_line === null ? null : {
      home_spread: row.home_spread, total: row.total_line, source: 'closing line', as_of: kickoff,
    },
    awayStarter: starter(row.away_qb_id, row.away_qb_name),
    homeStarter: starter(row.home_qb_id, row.home_qb_name),
    awayRest: row.away_rest,
    homeRest: row.home_rest,
    notes: [],
  }
}

function observedWeather(row: GameRow): Weather | null {
  if (row.roof !== 'outdoors' || row.temp === null || row.wind === null) return null
  return {
    temperature_f: row.temp, wind_mph: row.wind, gust_mph: null, precipitation_probability: null,
    summary: 'Recorded at the stadium', forecast_at: `${row.gameday}T12:00:00-05:00`, source_url: PLACEHOLDER,
  }
}

async function replaySeason(store: Store, season: number): Promise<Replayed[]> {
  const rows = await store.all<GameRow>(`
    select g.* replace (${moved('away_team')} as away_team, ${moved('home_team')} as home_team), p.plays
    from games g left join (select game_id, count(*) plays from plays group by 1) p using (game_id)
    where g.season = ${season} and g.week >= ${FIRST_WEEK} and g.home_score is not null
    order by g.week, g.game_id`)
  const happened = new Map((await store.all<{ game_id: string; off: string } & Happened & { value_all: number | null; value_pass: number | null }>(`
    select game_id, off, avg(hit::int) filter (dropback) pressure, avg(pass_oe) filter (live) pass_lean,
      avg(big_pass::int) filter (dropback) big_pass, avg(blitz::int) blitz,
      avg(epa) value_all, avg(epa) filter (dropback) value_pass
    from plays where season = ${season} group by 1, 2`)).map(row => [`${row.game_id} ${row.off}`, row]))
  const valueOf = (id: string, team: string): Value => {
    const row = happened.get(`${id} ${team}`)
    return { all: row?.value_all ?? null, pass: row?.value_pass ?? null }
  }
  const nothing: Happened = { pressure: null, pass_lean: null, big_pass: null, blitz: null }
  const shares = await store.all<{ week: number; team: string; player_id: string; share: number }>(`
    select week, team, player_id, carries / greatest(sum(carries) over (partition by week, team), 1) as share
    from usage where season = ${season}`)
  const replayed: Replayed[] = []
  for (const week of [...new Set(rows.map(row => row.week))]) {
    const slate = rows.filter(row => row.week === week)
    const games = await assembleWeek(store, {
      season, week,
      round: ROUNDS[slate[0].game_type] ?? `Week ${week}`,
      games: slate.map(schedule),
    })
    games.forEach((game, index) => {
      const row = slate[index]
      const weather = observedWeather(row)
      replayed.push({
        input: { game, weather, weatherNote: weather ? null : 'No outdoor weather was recorded for this game.' },
        split: splitOf(season, row.game_type),
        home: row.home_score,
        away: row.away_score,
        plays: Number(row.plays),
        offense: {
          home: happened.get(`${row.game_id} ${row.home_team}`) ?? nothing,
          away: happened.get(`${row.game_id} ${row.away_team}`) ?? nothing,
        },
        carries: new Map(shares.filter(item => Number(item.week) === week && [row.home_team, row.away_team].includes(item.team))
          .map(item => [item.player_id, item.share])),
        value: { home: valueOf(row.game_id, row.home_team), away: valueOf(row.game_id, row.away_team) },
      })
    })
  }
  return replayed
}

// One season at a time, each with the season before it, to keep memory small.
export async function replay(seasons = SEASONS): Promise<Replayed[]> {
  const all: Replayed[] = []
  for (const season of seasons) {
    const store = await openStore(CACHE, [season - 1, season])
    for (const table of ['snaps', 'injuries', 'usage', 'rosters']) await store.all(`update ${table} set team = ${moved('team')}`)
    all.push(...await replaySeason(store, season))
    store.close()
  }
  return all
}
