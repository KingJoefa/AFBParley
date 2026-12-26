import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { parse } from 'csv-parse/sync'
import { WEEK_FILE_VERSION, WeekFileSchema, type WeekFile, type WeekGame } from '@/engine/contracts'
import { gameWindowEnd } from '@/lib/nfl/game'
import { getTeamDisplayName } from '@/lib/nfl/teams'
import { assembleWeek } from '@/pipeline/assemble'
import { compareWithPrevious, findProblems, substance } from '@/pipeline/check'
import { downloadGames, downloadSeason } from '@/pipeline/download'
import { finalRegularWeek } from '@/pipeline/features'
import { addInjuryDates, fetchInjuryNews } from '@/pipeline/injury-news'
import {
  chooseWeek, currentSeason, fetchEspn, mergeSchedule, NFLVERSE_GAME_COLUMNS, placeholderWeeks, readSavedSchedule, roundLabel,
  superBowlWeek, type NflverseGame, type PlannedGame,
} from '@/pipeline/schedule'
import { applyConfirmedStarters } from '@/pipeline/starters'
import { openStore, type Store } from '@/pipeline/store'

// npx tsx pipeline/run.ts --out <dir> [--cache <dir>] [--season Y --week N]
// Writes <out>/week.json and, when something of substance changed,
// <out>/history/SEASON-wkNN/<time>.json. Writes nothing unless every check passes.

const DAY_MS = 24 * 60 * 60 * 1000
type Source = WeekFile['sources'][number]

const dateText = (iso: string) => new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', month: 'long', day: 'numeric',
}).format(new Date(iso))
const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

const cli = parseArgs({
  options: {
    out: { type: 'string' },
    cache: { type: 'string' },
    season: { type: 'string' },
    week: { type: 'string' },
  },
}).values

function integer(name: string, value?: string): number | undefined {
  if (value === undefined) return undefined
  if (!/^\d+$/.test(value)) throw new Error(`--${name} must be a whole number`)
  return Number(value)
}

// Which finished games have no plays yet. `finished` runs up to the week before.
async function playsCoverage(store: Store, season: number, week: number, planned: PlannedGame[], now: Date) {
  const rows = await store.all<{ week: number; team: string }>(
    `select distinct week::int as week, off as team from plays where season = ${season} and week < ${week}`)
  const have = new Set(rows.map(row => `${Number(row.week)}|${row.team}`))
  const missing = planned.filter(game =>
    game.week < week && game.status !== 'canceled' && game.status !== 'postponed'
    && (game.status === 'final' || gameWindowEnd(game.kickoff) < now.getTime())
    && !have.has(`${game.week}|${game.home}`))
  const last = Math.max(0, ...rows.map(row => Number(row.week)))
  const covers = (last ? `Plays through ${roundLabel(season, last)}` : 'No plays yet this season')
    + (missing.length ? `; ${count(missing.length, 'finished game')} not in yet` : '')
  return { missing, covers }
}

async function build(work: string): Promise<{ file: WeekFile; report: string[] } | { over: string }> {
  const now = new Date()
  const wantedSeason = integer('season', cli.season)
  const wantedWeek = integer('week', cli.week)
  if (wantedSeason !== undefined && wantedWeek === undefined) throw new Error('--season needs --week')

  const gamesFile = await downloadGames(work, cli.cache)
  const list = (parse(await readFile(path.join(work, 'games.csv'), 'utf8'), { columns: true, bom: true }) as Record<string, string>[])
    .map(row => ({ season: Number(row.season), gameday: row.gameday, played: /^\d+$/.test(row.home_score) }))
  const season = wantedSeason ?? currentSeason(list, now)
  const files = await downloadSeason({
    dir: work, season, cache: cli.cache,
    gamesPlayed: list.some(game => game.season === season && game.played),
  })

  const store = await openStore(work, [season - 1, season])
  try {
    const nflverse = await store.all<NflverseGame>(`select ${NFLVERSE_GAME_COLUMNS} from games where season = ${season}`)
    const saved = await readSavedSchedule(season)
    const base = { saved, nflverse, nflverseFetchedAt: gamesFile.fetchedAt }

    // Ask ESPN about the likely week and its neighbours, and about every
    // playoff round once the regular season is nearly done.
    const fallback = mergeSchedule({ ...base, espn: [] })
    const guess = wantedWeek ?? chooseWeek(season, fallback, now).week
    const until = guess >= finalRegularWeek(season) - 1 ? superBowlWeek(season) : guess + 1
    const weeks = wantedWeek !== undefined
      ? [wantedWeek]
      : Array.from({ length: until - Math.max(1, guess - 1) + 1 }, (_, index) => Math.max(1, guess - 1) + index)
    const espn = await fetchEspn(season, weeks)
    for (const error of espn.errors) console.warn(`ESPN, ${error}`)
    for (const line of espn.skipped) console.warn(`Skipped: ${line}`)

    const planned = mergeSchedule({ ...base, espn: espn.games })
    const choice = wantedWeek !== undefined ? { week: wantedWeek, phase: 'chosen by hand' } : chooseWeek(season, planned, now)
    if (choice.phase === 'over') return { over: `The ${season} season is over.` }
    const { week } = choice
    const round = roundLabel(season, week)
    const games = planned.filter(game => game.week === week)
    if (!games.length) throw new Error(`No games found for ${season} ${round}`)

    const report = [`${season} ${round} (${choice.phase}), ${count(games.length, 'game')}`]
    const conflicts = planned.filter(game => game.week >= week && game.conflict)
    report.push(`Kickoffs that differ between sources from ${round} on: ${conflicts.length}`)
    for (const game of conflicts) report.push(`  ${roundLabel(season, game.week)} ${game.away} at ${game.home}: ${game.conflict}`)
    for (const number of placeholderWeeks(nflverse)) {
      if (number >= week) report.push(`  ${roundLabel(season, number)}: nflverse has placeholder times only, not compared`)
    }

    // Schedule source
    const espnOk = espn.weeks.has(week)
    const usesSaved = !espnOk && games.some(game => game.kickoffSource === 'saved')
    const fallbackText = usesSaved ? `our saved schedule from ${dateText(saved!.imported_at)}` : 'the nflverse schedule'
    if (!espnOk) {
      for (const game of games) {
        const from = game.kickoffSource === 'saved' ? `our saved schedule from ${dateText(saved!.imported_at)}` : 'the nflverse schedule'
        game.notes.push(`ESPN's schedule was unavailable, so the kickoff and venue come from ${from}.`)
      }
    }
    const roundName = round.replace(/^(Wild|Div)/, 'the $1').replace(/^(Conf|Super)/, 'the $1')
    const undecided = espn.skipped.filter(line => line.startsWith(`${round}:`)).length
    const scheduleSource: Source = {
      id: 'schedule', name: 'NFL schedule (ESPN)', url: 'https://www.espn.com/nfl/schedule',
      fetched_at: espnOk ? espn.fetchedAt : usesSaved ? saved!.imported_at : gamesFile.fetchedAt,
      covers: espnOk
        ? `${count(games.length, 'game')} in ${roundName}${undecided ? `; ${count(undecided, 'matchup')} not set yet` : ''}`
        : `ESPN was unavailable; using ${fallbackText}`,
      state: espnOk ? 'ok' : 'stale',
    }

    // Play-by-play
    const plays = await playsCoverage(store, season, week, planned, now)
    const behind = new Set(plays.missing.flatMap(game => [game.home, game.away]))
    for (const game of games) {
      for (const team of [game.away, game.home]) {
        if (behind.has(team)) game.notes.push(`Plays from a finished ${getTeamDisplayName(team)} game are not in yet, so their numbers are behind.`)
      }
    }

    // games.csv
    const unscored = planned.filter(game => game.week < week && game.status !== 'final' && game.status !== 'canceled'
      && game.status !== 'postponed' && gameWindowEnd(game.kickoff) + DAY_MS < now.getTime()).length
    const lined = games.filter(game => game.line).length

    let assembled = await assembleWeek(store, { season, week, round, games: applyConfirmedStarters(games, season, week) })

    // Injury reports need snap counts to say how much a player matters.
    const seasonStarted = plays.missing.length > 0 || plays.covers.startsWith('Plays')
    const reportsOk = files.injuries.state === 'ok' || (files.injuries.state === 'missing' && !seasonStarted)
    const snapsOk = files.snaps.state === 'ok' || (files.snaps.state === 'missing' && !seasonStarted)
    if (!reportsOk || !snapsOk) {
      const reason = reportsOk
        ? 'Snap counts could not be loaded, so injuries cannot be weighed right now.'
        : 'Injury reports could not be loaded.'
      const strip = (side: WeekGame['home']) => ({ ...side, injuries: [], injury_report: false, ...(reportsOk ? {} : { lead_back: undefined }) })
      assembled = assembled.map(item => ({
        ...item,
        home: strip(item.home),
        away: strip(item.away),
        notes: [...item.notes.filter(note => !note.includes('filed injury statuses')), reason],
      }))
    }
    const [{ latest }] = await store.all<{ latest: number | null }>(
      `select max(week) latest from injuries where season = ${season} and week <= ${week}`)
    const reporting = assembled.flatMap(item => [item.home, item.away]).filter(side => side.injury_report).length
    const injurySource: Source = {
      id: 'injuries', name: 'nflverse injury reports', url: 'https://github.com/nflverse/nflverse-data/releases/tag/injuries',
      fetched_at: files.injuries.fetchedAt,
      covers: !reportsOk ? 'Could not be loaded'
        : !snapsOk ? 'Snap counts could not be loaded'
          : latest === null ? 'No reports yet this season'
            : `Reports through ${roundLabel(season, Number(latest))}; game statuses for ${reporting} of ${games.length * 2} teams`,
      state: !reportsOk || !snapsOk ? 'failed' : latest !== null && Number(latest) < week - 1 ? 'stale' : 'ok',
    }

    // Blitz counts are extra: without them the blitz finding is missing and nothing else is.
    const [{ charted }] = await store.all<{ charted: number | null }>(
      `select max(week) charted from plays where season = ${season} and blitz is not null`)
    const chartingOk = files.charting.state === 'ok' || (files.charting.state === 'missing' && !seasonStarted)
    const latestPlayed = Math.max(0, ...planned.filter(game => game.week < week && game.status === 'final').map(game => game.week))
    const chartingSource: Source = {
      id: 'ftn', name: 'FTN Data blitz counts, via nflverse', url: 'https://github.com/nflverse/nflverse-data/releases/tag/ftn_charting',
      fetched_at: files.charting.fetchedAt,
      covers: !chartingOk ? 'Could not be loaded' : charted === null ? 'No games charted yet this season' : `Games through ${roundLabel(season, Number(charted))}`,
      state: !chartingOk ? 'failed' : Number(charted ?? 0) < latestPlayed ? 'stale' : 'ok',
    }

    assembled = addInjuryDates(assembled, await fetchInjuryNews())
    const [{ used }] = await store.all<{ used: number | null }>(`select max(week) used from usage where season = ${season} and week < ${week}`)
    const [{ listed }] = await store.all<{ listed: number }>(`select count(distinct team)::int listed from rosters where season = ${season} and week = ${week}`)
    const carriesFailed = [files.players, files.rosters].some(item => item.state === 'failed' || (item.state === 'missing' && seasonStarted))
    const carriesSource: Source = {
      id: 'players', name: 'nflverse player stats and rosters', url: 'https://github.com/nflverse/nflverse-data/releases/tag/stats_player',
      fetched_at: files.players.fetchedAt,
      covers: carriesFailed ? 'Could not be loaded'
        : `${used === null ? 'No games yet this season' : `Games through ${roundLabel(season, Number(used))}`}; ${Number(listed) ? `${round} rosters for ${listed} teams` : `no ${round} rosters yet`}`,
      state: carriesFailed ? 'failed' : Number(used ?? 0) < latestPlayed || (seasonStarted && !Number(listed)) ? 'stale' : 'ok',
    }

    const file: WeekFile = {
      schema_version: WEEK_FILE_VERSION,
      generated_at: now.toISOString(),
      season, week, round,
      sources: [
        {
          id: 'pbp', name: 'nflverse play-by-play', url: 'https://github.com/nflverse/nflverse-data/releases/tag/pbp',
          fetched_at: files.pbp.fetchedAt, covers: plays.covers, state: plays.missing.length ? 'stale' : 'ok',
        },
        {
          id: 'games', name: 'nflverse schedules, lines and starters', url: 'https://github.com/nflverse/nfldata',
          fetched_at: gamesFile.fetchedAt,
          covers: `Lines for ${lined} of ${count(games.length, 'game')}`
            + (unscored ? `; ${count(unscored, 'finished game')} without a score` : ''),
          state: unscored ? 'stale' : 'ok',
        },
        injurySource,
        chartingSource,
        carriesSource,
        scheduleSource,
      ],
      games: assembled,
    }
    const problems = findProblems(file)
    if (problems.length) throw new Error(`Refusing to publish:\n  ${problems.join('\n  ')}`)
    for (const source of file.sources) report.push(`${source.id}: ${source.state}. ${source.covers} (${source.fetched_at})`)
    return { file, report }
  } finally {
    store.close()
  }
}

async function readPrevious(target: string): Promise<WeekFile | null> {
  const text = await readFile(target, 'utf8').catch(() => null)
  if (text === null) return null
  try {
    return WeekFileSchema.parse(JSON.parse(text))
  } catch {
    console.warn('The published file is not valid, so it will be replaced.')
    return null
  }
}

async function main() {
  if (!cli.out) throw new Error('Usage: npx tsx pipeline/run.ts --out <dir> [--cache <dir>] [--season Y --week N]')
  const out = path.resolve(cli.out)
  const work = await mkdtemp(path.join(tmpdir(), 'swantail-'))
  try {
    const result = await build(work)
    if ('over' in result) {
      console.log(`${result.over} Keeping the last published file.`)
      return
    }
    const { file, report } = result
    console.log(report.join('\n'))

    const target = path.join(out, 'week.json')
    const previous = await readPrevious(target)
    if (previous && cli.week === undefined) {
      const verdict = compareWithPrevious(file, previous)
      if (!verdict.publish) {
        console.warn(`Keeping the published file: ${verdict.reason}.`)
        return
      }
    }
    await mkdir(out, { recursive: true })
    await writeFile(`${target}.partial`, `${JSON.stringify(file)}\n`)
    await rename(`${target}.partial`, target)
    console.log(`Wrote ${target}`)
    if (previous && substance(previous) === substance(file)) {
      console.log('Nothing of substance changed, so no history copy.')
      return
    }
    const history = path.join(out, 'history', `${file.season}-wk${String(file.week).padStart(2, '0')}`)
    await mkdir(history, { recursive: true })
    const copy = path.join(history, `${file.generated_at.replace(/[:.]/g, '-')}.json`)
    await writeFile(copy, `${JSON.stringify(file)}\n`)
    console.log(`Wrote ${copy}`)
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
