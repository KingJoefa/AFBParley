import path from 'node:path'
import { DuckDBInstance, type DuckDBConnection } from '@duckdb/node-api'

// Files downloaded from nflverse, by season: pbp_YYYY.parquet, inj_YYYY.csv,
// snaps_YYYY.csv, ftn_, player_ and roster_YYYY.parquet (the last season asked for only), and games.csv for every season.
export type Store = { all<T>(sql: string): Promise<T[]>; close(): void }

const csv = (file: string) =>
  `read_csv('${file}', all_varchar=true, nullstr=['NA',''], union_by_name=true)`
// nflverse uses LA for the Rams.
export const team = (column: string) => `case ${column} when 'LA' then 'LAR' else ${column} end`

const GARBAGE_WP = 0.05
// FTN's play charting starts here.
export const FIRST_CHARTED_SEASON = 2022
// Before 2017, hundreds of players marked as on reserve were in fact playing.
export const FIRST_ROSTER_SEASON = 2017

// `seasons` must include the season before the first one you ask features for:
// quarterback estimates lean on it.
export async function openStore(dir: string, seasons: number[]): Promise<Store> {
  const instance = await DuckDBInstance.create(':memory:')
  const connection: DuckDBConnection = await instance.connect()
  const file = (name: string) => path.join(dir, name).replace(/'/g, "''")
  const list = (prefix: string, ext: string, years = seasons) =>
    `[${years.map(year => `'${file(`${prefix}_${year}.${ext}`)}'`).join(',')}]`

  // Blitz: at least one extra rusher, as charted by FTN. Null when a play is not charted.
  const charted = Math.max(...seasons)
  await connection.run(charted >= FIRST_CHARTED_SEASON
    ? `create table charting as select nflverse_game_id as game_id, nflverse_play_id::double as play_id, n_blitzers > 0 as blitz
        from read_parquet('${file(`ftn_${charted}.parquet`)}') where n_blitzers is not null`
    : 'create table charting (game_id varchar, play_id double, blitz boolean)')
  // One row per real play. `g` is the seconds since the same offense's previous snap.
  await connection.run(`create table plays as
    select season, week, game_id, ${team('posteam')} as off, ${team('defteam')} as def,
      epa, success, pass, wp, qb_epa, pass_oe, id as player_id,
      (coalesce(qb_dropback, 0) = 1) as dropback,
      (coalesce(sack, 0) = 1 or coalesce(qb_hit, 0) = 1) as hit,
      wp between ${GARBAGE_WP} and ${1 - GARBAGE_WP} as live,
      (coalesce(qb_dropback, 0) = 1 and coalesce(complete_pass, 0) = 1 and yards_gained >= 20) as big_pass,
      case when coalesce(qb_dropback, 0) = 1 then blitz end as blitz,
      case when prev_off = posteam and prev_drive = drive and wp between 0.2 and 0.8 and qtr <= 3
        and gap between 5 and 45 then gap end as neutral_gap
    from (
      select *, lag(posteam) over w as prev_off, lag(drive) over w as prev_drive,
        lag(game_seconds_remaining) over w - game_seconds_remaining as gap
      from read_parquet(${list('pbp', 'parquet')}, union_by_name=true)
      where (pass = 1 or rush = 1) and epa is not null and posteam is not null
      window w as (partition by game_id order by play_id)
    ) left join charting using (game_id, play_id)`)
  // Starter = most dropbacks for the team in that game.
  await connection.run(`create table starts as
    select season, week, off as team, arg_max(player_id, n) as player_id from (
      select season, week, off, player_id, count(*) n from plays
      where dropback and player_id is not null group by all) group by all`)
  const latest = Math.max(...seasons)
  const usable = latest >= FIRST_ROSTER_SEASON
  await connection.run(`create table usage (season int, week int, team varchar, player_id varchar, player varchar, position varchar, carries double)`)
  await connection.run(`create table rosters (season int, week int, team varchar, player_id varchar, status varchar)`)
  if (usable) {
    await connection.run(`insert into usage select season::int, week::int, ${team('team')}, player_id, player_display_name, position,
        coalesce(carries::double, 0)
      from read_parquet('${file(`player_${latest}.parquet`)}') where player_id is not null and team is not null`)
    await connection.run(`insert into rosters select season::int, week::int, ${team('team')}, gsis_id, status
      from read_parquet('${file(`roster_${latest}.parquet`)}')`)
  }
  // Injury reports with snap counts to weigh them go back to 2013.
  const reportYears = seasons.filter(year => year >= 2013)
  await connection.run(`create table snaps as
    select season::int as season, week::int as week, ${team('team')} as team, player, position,
      offense_pct::double as offense_pct, defense_pct::double as defense_pct
    from ${csv('@@').replace("'@@'", list('snaps', 'csv', reportYears))}`)
  await connection.run(`create table injuries as
    select season::int as season, week::int as week, ${team('team')} as team, gsis_id, full_name, position,
      report_status, coalesce(report_primary_injury, practice_primary_injury) as injury
    from ${csv('@@').replace("'@@'", list('inj', 'csv', reportYears))}`)
  await connection.run(`create table games as
    select game_id, season::int as season, week::int as week, game_type, gameday, gametime,
      ${team('away_team')} as away_team, ${team('home_team')} as home_team,
      away_score::int as away_score, home_score::int as home_score, location, stadium, roof,
      -(spread_line::double) as home_spread, total_line::double as total_line,
      temp::double as temp, wind::double as wind, away_rest::int as away_rest, home_rest::int as home_rest,
      away_qb_id, home_qb_id, away_qb_name, home_qb_name
    from ${csv(file('games.csv'))}`)

  return {
    async all<T>(sql: string) {
      const reader = await connection.runAndReadAll(sql)
      return reader.getRowObjectsJson().map(row => row as T)
    },
    close() {
      connection.closeSync()
      instance.closeSync()
    },
  }
}
