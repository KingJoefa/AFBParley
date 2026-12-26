import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { DuckDBInstance } from '@duckdb/node-api'
import { FIT_ENDINGS, endingKey, opponentKey, sameTeamKey, type FitCell } from '@/engine/fit'
import { ENDING_PARTS, RIPPLE_LABELS, RIPPLE_ROLES, STANDS_OUT, cellKey, type Cell } from '@/engine/ripples'

// npx tsx backtest/ripples.ts   counts what came with each kind of ending; rewrites
//                               engine/ripples.json, engine/fit.json and their sections of RESULTS.md
//
// One row per team and game. Each role is a yes or no: did the player beat their own
// season average so far? Averages use earlier weeks only, and at least four games.
// Regular season only. Missing files are downloaded.

const CACHE = path.resolve(process.cwd(), '.cache/nflverse')
const RELEASES = 'https://github.com/nflverse/nflverse-data/releases/download/stats_player'
const GAMES = 'https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv'
const FIRST = 2015
const LAST = 2026
const LAST_WEEK = 15 // of the last season. Fixed, so a rerun gives the same table.
const CHECK_FROM = 2025
const SEASONS = Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i)

async function fetchMissing(url: string, name: string) {
  const file = path.join(CACHE, name)
  if (existsSync(file)) return
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  await writeFile(file, Buffer.from(await response.arrayBuffer()))
}

const file = (name: string) => `'${path.join(CACHE, name).replace(/'/g, "''")}'`

// The player with the highest average so far, among those who took part.
const role = (position: string, average: string, tookPart: string) => `
  select *, row_number() over (partition by season, week, team order by ${average} desc, player_id) r
  from form where position = '${position}' and games >= 4 and ${tookPart}`

const SQL = `
  with stats as (
    select season, week, team, player_id, position, coalesce(attempts, 0) att, coalesce(passing_yards, 0) py,
      coalesce(carries, 0) car, coalesce(rushing_yards, 0) ry, coalesce(targets, 0) tg, coalesce(receiving_yards, 0) rey
    from read_parquet([${SEASONS.map(year => file(`player_${year}.parquet`)).join(',')}], union_by_name=true)
    where season_type = 'REG' and (season < ${LAST} or week <= ${LAST_WEEK})),
  form as (
    select *, count(*) over before games, avg(att) over before a_att, avg(py) over before a_py,
      avg(car) over before a_car, avg(ry) over before a_ry, avg(rey) over before a_rey
    from stats window before as (partition by season, player_id order by week rows between unbounded preceding and 1 preceding)),
  qb as (${role('QB', 'a_att', 'att >= 10')}), rb as (${role('RB', 'a_car', 'car > 0')}),
  wr as (${role('WR', 'a_rey', 'tg > 0')}), te as (${role('TE', 'a_rey', 'tg > 0')}),
  games as (
    select season::int season, week::int as week, home_team, away_team, home_score::int hs, away_score::int aws,
      spread_line::double spread, total_line::double total
    from read_csv(${file('games.csv')}, all_varchar=true, nullstr=['NA',''])
    where game_type = 'REG' and home_score is not null and season::int between ${FIRST} and ${LAST}
      and (season::int < ${LAST} or week::int <= ${LAST_WEEK})),
  sides as (
    select season, week, home_team team, away_team opponent, hs - aws margin, hs - aws - spread beat, hs + aws - total extra from games
    union all
    select season, week, away_team, home_team, aws - hs, aws - hs + spread, hs + aws - total from games)
  select s.season, s.week, s.team, s.opponent, s.margin, s.beat, s.extra,
    qb.att > qb.a_att qb_attempts, qb.py > qb.a_py qb_yards, rb.car > rb.a_car rb_carries, rb.ry > rb.a_ry rb_yards,
    w1.rey > w1.a_rey wr1_yards, w2.rey > w2.a_rey wr2_yards, te.rey > te.a_rey te_yards
  from sides s
  left join qb on qb.season = s.season and qb.week = s.week and qb.team = s.team and qb.r = 1
  left join rb on rb.season = s.season and rb.week = s.week and rb.team = s.team and rb.r = 1
  left join wr w1 on w1.season = s.season and w1.week = s.week and w1.team = s.team and w1.r = 1
  left join wr w2 on w2.season = s.season and w2.week = s.week and w2.team = s.team and w2.r = 2
  left join te on te.season = s.season and te.week = s.week and te.team = s.team and te.r = 1`

type Row = { season: number; week: number; team: string; opponent: string; margin: number; beat: number | null; extra: number | null } & Record<string, boolean | number | null>

// Pushes, ties and missing lines belong to neither side, only to "any".
const sign = (value: number | null, up: string, down: string) => (value === null || value === 0 ? [] : [value > 0 ? up : down])
function partsOf(row: Row): string[][] {
  const size = Math.abs(row.margin)
  return [
    ['any', ...sign(row.margin, 'win', 'loss')],
    ['any', ...sign(row.beat, 'cover', 'miss')],
    ['any', ...sign(row.extra, 'over', 'under')],
    ['any', ...(size >= 14 ? ['blowout'] : size <= 8 ? ['one_score'] : [])],
  ]
}

function count(rows: Row[]): Record<string, Cell> {
  const cells: Record<string, Cell> = {}
  for (const result of ENDING_PARTS.result) for (const spread of ENDING_PARTS.spread) {
    for (const total of ENDING_PARTS.total) for (const margin of ENDING_PARTS.margin) {
      cells[cellKey({ result, spread, total, margin })] = RIPPLE_ROLES.map(() => [0, 0])
    }
  }
  for (const row of rows) {
    const [results, spreads, totals, margins] = partsOf(row)
    for (const result of results) for (const spread of spreads) for (const total of totals) for (const margin of margins) {
      const cell = cells[[result, spread, total, margin].join('.')]
      RIPPLE_ROLES.forEach((id, index) => {
        if (row[id] === null) return
        cell[index][1] += 1
        if (row[id]) cell[index][0] += 1
      })
    }
  }
  return cells
}

// Two things in the same game: a player idea with an ending, a teammate or an opponent.
function countPairs(rows: Row[]): Map<string, FitCell> {
  const other = new Map(rows.map(row => [`${row.season} ${row.week} ${row.team}`, row]))
  const pairs: [key: string, seen: (row: Row) => [first: boolean, second: boolean | number | string | null] | null][] = [
    ...FIT_ENDINGS.flatMap(ending => RIPPLE_ROLES.map((role): (typeof pairs)[number] => [
      endingKey(ending, role), row => [partsOf(row).some(part => part.includes(ending)), row[role]],
    ])),
    ...RIPPLE_ROLES.flatMap((first, index) => RIPPLE_ROLES.slice(index + 1).map((second): (typeof pairs)[number] => [
      sameTeamKey(first, second), row => (row[first] === null ? null : [Boolean(row[first]), row[second]]),
    ])),
    // Each game is seen from both sides, so a role against itself is counted twice.
    ...RIPPLE_ROLES.flatMap((first, index) => RIPPLE_ROLES.slice(index).map((second): (typeof pairs)[number] => [
      opponentKey(first, second), row => {
        const theirs = other.get(`${row.season} ${row.week} ${row.opponent}`)
        return row[first] === null || !theirs ? null : [Boolean(row[first]), theirs[second]]
      },
    ])),
  ]
  const tally = (seen: (typeof pairs)[number][1], pool: Row[]) => {
    let [given, hits, games, usual] = [0, 0, 0, 0]
    for (const row of pool) {
      const found = seen(row)
      if (!found || found[1] === null) continue
      games += 1
      if (found[1]) usual += 1
      if (found[0]) given += 1
      if (found[0] && found[1]) hits += 1
    }
    return { given, hits, games, usual, gap: hits / given - usual / games }
  }
  const [old, recent] = [rows.filter(row => row.season < CHECK_FROM), rows.filter(row => row.season >= CHECK_FROM)]
  return new Map(pairs.map(([key, seen]) => {
    const { given, hits, games, usual } = tally(seen, rows)
    const steady = Math.sign(tally(seen, old).gap) === Math.sign(tally(seen, recent).gap) ? 1 : 0
    return [key, [given, hits, games, usual, steady]]
  }))
}

async function main() {
  await mkdir(CACHE, { recursive: true })
  await Promise.all([
    fetchMissing(GAMES, 'games.csv'),
    ...SEASONS.map(year => fetchMissing(`${RELEASES}/stats_player_week_${year}.parquet`, `player_${year}.parquet`)),
  ])
  const instance = await DuckDBInstance.create(':memory:')
  const connection = await instance.connect()
  const rows = (await connection.runAndReadAll(SQL)).getRowObjectsJson() as Row[]
  connection.closeSync()
  instance.closeSync()

  const table = { covers: `regular seasons 2015 to 2026, through Week ${LAST_WEEK} of 2026`, cells: count(rows) }
  const json = JSON.stringify(table).replace(/"([a-z_]+\.[a-z_.]+)"/g, '\n"$1"').replace(/}}$/, '\n}}\n')
  await writeFile(path.resolve(process.cwd(), 'engine/ripples.json'), json)
  const pairs = countPairs(rows)
  await writeFile(path.resolve(process.cwd(), 'engine/fit.json'),
    `{"covers":${JSON.stringify(table.covers)},"cells":{\n${[...pairs].map(([key, cell]) => `${JSON.stringify(key)}:${JSON.stringify(cell)}`).join(',\n')}\n}}\n`)

  const old = count(rows.filter(row => row.season < CHECK_FROM))
  const recent = count(rows.filter(row => row.season >= CHECK_FROM))
  const show = ([hits, n]: [number, number]) => `${Math.round((hits / n) * 100)}% (${n})`
  const endings: [string, string][] = [
    ['Every game', 'any.any.any.any'], ['Win', 'win.any.any.any'], ['Loss', 'loss.any.any.any'],
    ['Win by 14+', 'win.any.any.blowout'], ['Loss by 14+', 'loss.any.any.blowout'],
    ['Win, over', 'win.any.over.any'], ['Win, under', 'win.any.under.any'],
    ['Loss, over', 'loss.any.over.any'], ['Loss, under', 'loss.any.under.any'],
  ]
  const lines = [
    `| Ending | ${RIPPLE_ROLES.map(id => RIPPLE_LABELS[id]).join(' | ')} |`, `| --- |${' --- |'.repeat(RIPPLE_ROLES.length)}`,
    ...endings.map(([label, key]) => `| ${label} | ${RIPPLE_ROLES.map((_, i) => `${show(old[key][i])}, ${show(recent[key][i])}`).join(' | ')} |`),
  ]
  console.log(lines.join('\n'))
  const results = path.resolve(process.cwd(), 'backtest/RESULTS.md')
  const [before, after] = (await readFile(results, 'utf8')).split(/<!-- ripples:start -->[\s\S]*<!-- ripples:end -->/)
  if (after === undefined) throw new Error('RESULTS.md has no ripples section')
  const percent = (part: number, whole: number) => Math.round((part / whole) * 100)
  const linked = [...pairs].map(([key, [given, hits, games, usual, steady]]) => ({ key, given, rate: percent(hits, given), usual: percent(usual, games), steady }))
    .filter(({ rate, usual, steady }) => steady && Math.abs(rate - usual) >= STANDS_OUT).sort((a, b) => (b.rate - b.usual) - (a.rate - a.usual))
  const fitLines = [
    `${linked.length} of ${pairs.size} pairs are linked:`, '', '| Pair | With the first | Usually | Cases |', '| --- | --- | --- | --- |',
    ...linked.map(({ key, given, rate, usual }) => `| ${key} | ${rate}% | ${usual}% | ${given} |`),
  ]
  const text = `${before}<!-- ripples:start -->\n${lines.join('\n')}\n<!-- ripples:end -->${after}`
  const [head, tail] = text.split(/<!-- fit:start -->[\s\S]*<!-- fit:end -->/)
  if (tail === undefined) throw new Error('RESULTS.md has no fit section')
  await writeFile(results, `${head}<!-- fit:start -->\n${fitLines.join('\n')}\n<!-- fit:end -->${tail}`)
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
