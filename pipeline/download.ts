import { mkdir, open, readFile, rename, stat, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { DuckDBInstance } from '@duckdb/node-api'

const RELEASES = 'https://github.com/nflverse/nflverse-data/releases/download'
const GAMES_URL = 'https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv'
const TIMEOUT_MS = 120_000
const RETRY_WAITS_MS = [3_000, 15_000]

export type FileResult = {
  name: string
  // missing: the source answered that the file does not exist (404), normal before Week 1
  state: 'ok' | 'missing' | 'failed'
  fetchedAt: string // when we got it, or tried to
  error?: string
}

type FileSpec = { name: string; url: string; columns: string[]; minRows: number }

// Only the columns pipeline/store.ts reads.
const PBP_COLUMNS = [
  'season', 'week', 'game_id', 'play_id', 'posteam', 'defteam', 'epa', 'success', 'pass', 'rush', 'wp', 'qb_epa',
  'pass_oe', 'id', 'qb_dropback', 'sack', 'qb_hit', 'drive', 'qtr', 'game_seconds_remaining',
  'complete_pass', 'yards_gained',
]
export const CHARTING_COLUMNS = ['nflverse_game_id', 'nflverse_play_id', 'week', 'n_blitzers']
const INJURY_COLUMNS = [
  'season', 'week', 'team', 'gsis_id', 'full_name', 'position', 'report_status',
  'report_primary_injury', 'practice_primary_injury',
]
const SNAP_COLUMNS = ['season', 'week', 'team', 'player', 'position', 'offense_pct', 'defense_pct']
const GAME_COLUMNS = [
  'game_id', 'season', 'week', 'game_type', 'gameday', 'gametime', 'away_team', 'home_team', 'away_score', 'home_score',
  'location', 'stadium', 'roof', 'spread_line', 'total_line', 'temp', 'wind', 'away_rest', 'home_rest',
  'away_qb_id', 'home_qb_id', 'away_qb_name', 'home_qb_name',
]

const pbp = (season: number): FileSpec => ({
  name: `pbp_${season}.parquet`, url: `${RELEASES}/pbp/play_by_play_${season}.parquet`, columns: PBP_COLUMNS, minRows: 100,
})
const injuries = (season: number): FileSpec => ({
  name: `inj_${season}.csv`, url: `${RELEASES}/injuries/injuries_${season}.csv`, columns: INJURY_COLUMNS, minRows: 1,
})
const snaps = (season: number): FileSpec => ({
  name: `snaps_${season}.csv`, url: `${RELEASES}/snap_counts/snap_counts_${season}.csv`, columns: SNAP_COLUMNS, minRows: 1,
})
const charting = (season: number): FileSpec => ({
  name: `ftn_${season}.parquet`, url: `${RELEASES}/ftn_charting/ftn_charting_${season}.parquet`, columns: CHARTING_COLUMNS, minRows: 1,
})
const PLAYER_COLUMNS = ['season', 'week', 'team', 'player_id', 'player_display_name', 'position', 'carries']
const ROSTER_COLUMNS = ['season', 'week', 'team', 'gsis_id', 'status']
const players = (season: number): FileSpec => ({
  name: `player_${season}.parquet`, url: `${RELEASES}/stats_player/stats_player_week_${season}.parquet`, columns: PLAYER_COLUMNS, minRows: 1,
})
const rosters = (season: number): FileSpec => ({
  name: `roster_${season}.parquet`, url: `${RELEASES}/weekly_rosters/roster_weekly_${season}.parquet`, columns: ROSTER_COLUMNS, minRows: 1,
})

// Stands in when FTN has nothing for us, so every other finding still gets built.
export const writeEmptyCharting = (file: string) => duck(`copy (
  select ''::varchar as nflverse_game_id, 0 as nflverse_play_id, 0 as week, 0 as n_blitzers limit 0
) to ${quote(file)} (format parquet)`)
// The same for player stats and rosters. Text columns are enough: the store casts them.
export const writeEmpty = (file: string, columns: string[]) =>
  duck(`copy (select ${columns.map(column => `null::varchar as "${column}"`).join(', ')} limit 0) to ${quote(file)} (format parquet)`)
const GAMES: FileSpec = { name: 'games.csv', url: GAMES_URL, columns: GAME_COLUMNS, minRows: 5000 }

const message = (error: unknown): string => {
  if (!(error instanceof Error)) return String(error)
  const { cause } = error as { cause?: unknown }
  return cause instanceof Error ? `${error.message} (${cause.message})` : error.message
}

async function duck<T>(sql: string): Promise<T[]> {
  const instance = await DuckDBInstance.create(':memory:')
  const connection = await instance.connect()
  try {
    return (await connection.runAndReadAll(sql)).getRowObjectsJson() as T[]
  } finally {
    connection.closeSync()
    instance.closeSync()
  }
}

const quote = (file: string) => `'${file.replace(/'/g, "''")}'`

// Throws a plain reason when a file is not what it should be.
export async function checkFile(file: string, columns: string[], minRows: number): Promise<void> {
  const name = path.basename(file)
  if ((await stat(file)).size === 0) throw new Error(`${name} is empty`)
  let found: string[]
  let rows: number
  if (name.endsWith('.parquet')) {
    const handle = await open(file)
    const magic = Buffer.alloc(4)
    await handle.read(magic, 0, 4, 0).finally(() => handle.close())
    if (magic.toString() !== 'PAR1') throw new Error(`${name} is not a parquet file`)
    found = (await duck<{ column_name: string }>(`describe select * from read_parquet(${quote(file)})`)).map(row => row.column_name)
    rows = Number((await duck<{ n: string }>(`select count(*) n from read_parquet(${quote(file)})`))[0].n)
  } else {
    const lines = (await readFile(file, 'utf8')).replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/)
    found = lines[0].split(',').map(column => column.replace(/"/g, ''))
    rows = lines.length - 1
  }
  const absent = columns.filter(column => !found.includes(column))
  if (absent.length) throw new Error(`${name} is missing columns: ${absent.join(', ')}`)
  if (rows < minRows) throw new Error(`${name} has only ${rows} rows`)
}

async function get(spec: FileSpec, dir: string, cache?: string): Promise<FileResult> {
  const target = path.join(dir, spec.name)
  if (cache) {
    const source = path.resolve(cache, spec.name)
    const info = await stat(source).catch(() => null)
    if (!info) return { name: spec.name, state: 'missing', fetchedAt: new Date().toISOString(), error: `${source} does not exist` }
    const fetchedAt = info.mtime.toISOString()
    try {
      await checkFile(source, spec.columns, spec.minRows)
      await symlink(source, target)
      return { name: spec.name, state: 'ok', fetchedAt }
    } catch (error) {
      return { name: spec.name, state: 'failed', fetchedAt, error: message(error) }
    }
  }

  let last = ''
  for (let attempt = 0; attempt <= RETRY_WAITS_MS.length; attempt += 1) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, RETRY_WAITS_MS[attempt - 1]))
    const fetchedAt = new Date().toISOString()
    try {
      const response = await fetch(spec.url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (response.status === 404) {
        await response.body?.cancel()
        return { name: spec.name, state: 'missing', fetchedAt, error: `${spec.url} does not exist (404)` }
      }
      if (!response.ok) throw new Error(`${spec.url} answered ${response.status}`)
      const partial = path.join(dir, `partial-${spec.name}`)
      await writeFile(partial, Buffer.from(await response.arrayBuffer()))
      await checkFile(partial, spec.columns, spec.minRows)
      await rename(partial, target)
      return { name: spec.name, state: 'ok', fetchedAt }
    } catch (error) {
      last = message(error)
      console.warn(`${spec.name}: attempt ${attempt + 1} failed: ${last}`)
    }
  }
  return { name: spec.name, state: 'failed', fetchedAt: new Date().toISOString(), error: last }
}

// Lines, starters, scores. Nothing can be built without it.
export async function downloadGames(dir: string, cache?: string): Promise<FileResult> {
  await mkdir(dir, { recursive: true })
  const result = await get(GAMES, dir, cache)
  if (result.state !== 'ok') throw new Error(`Cannot build a week without games.csv: ${result.error}`)
  return result
}

export type SeasonFiles = { pbp: FileResult; injuries: FileResult; snaps: FileResult; charting: FileResult; players: FileResult; rosters: FileResult }

// Fetches this season and the one before. openStore needs every file to exist,
// so one that is allowed to be absent is replaced by an empty file with the
// right columns; the returned state says so.
export async function downloadSeason(params: {
  dir: string
  season: number
  gamesPlayed: boolean // games.csv has a final score this season
  cache?: string
}): Promise<SeasonFiles> {
  const { dir, season, gamesPlayed, cache } = params
  const specs = [season, season - 1].flatMap(year => [pbp(year), injuries(year), snaps(year)])
  const [currentPbp, currentInjuries, currentSnaps, priorPbp, priorInjuries, priorSnaps, currentCharting, currentPlayers, currentRosters] =
    await Promise.all([...specs, charting(season), players(season), rosters(season)].map(spec => get(spec, dir, cache)))

  if (priorPbp.state !== 'ok') {
    throw new Error(`Cannot build a week without last season's play-by-play: ${priorPbp.error}`)
  }
  if (currentPbp.state === 'failed' || (currentPbp.state === 'missing' && gamesPlayed)) {
    throw new Error(`Cannot build a week without ${season} play-by-play: ${currentPbp.error}`)
  }
  if (currentPbp.state === 'missing') {
    console.warn(`No ${season} play-by-play yet, which is normal before the first game.`)
    await duck(`copy (select * from read_parquet(${quote(path.join(dir, priorPbp.name))}) limit 0)
      to ${quote(path.join(dir, currentPbp.name))} (format parquet)`)
  }
  if (currentCharting.state !== 'ok') {
    console.warn(`Continuing without ${currentCharting.name}: ${currentCharting.error}`)
    await writeEmptyCharting(path.join(dir, currentCharting.name))
  }
  for (const [file, columns] of [[currentPlayers, PLAYER_COLUMNS], [currentRosters, ROSTER_COLUMNS]] as const) {
    if (file.state === 'ok') continue
    console.warn(`Continuing without ${file.name}: ${file.error}`)
    await writeEmpty(path.join(dir, file.name), columns)
  }
  const optional: [FileResult, string[]][] = [
    [currentInjuries, INJURY_COLUMNS], [priorInjuries, INJURY_COLUMNS],
    [currentSnaps, SNAP_COLUMNS], [priorSnaps, SNAP_COLUMNS],
  ]
  for (const [file, columns] of optional) {
    if (file.state === 'ok') continue
    console.warn(`Continuing without ${file.name}: ${file.error}`)
    // Season 0 matches no query; a file with only a header confuses the CSV reader.
    const row = columns.map(column => (column === 'season' || column === 'week' ? '0' : ''))
    await writeFile(path.join(dir, file.name), `${columns.join(',')}\n${row.join(',')}\n`)
  }
  return { pbp: currentPbp, injuries: currentInjuries, snaps: currentSnaps, charting: currentCharting, players: currentPlayers, rosters: currentRosters }
}
