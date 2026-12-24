import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { GameStatusSchema, TeamCodeSchema, gameWindowEnd, isKickoffTbd, type Game } from '@/lib/nfl/game'
import { isTeamCode, type TeamCode } from '@/lib/nfl/teams'
import { getVenue } from '@/lib/nfl/venues'
import type { ScheduledGame } from '@/pipeline/assemble'
import { finalRegularWeek } from '@/pipeline/features'

// ESPN decides kickoff, venue, status and postseason matchups. nflverse
// games.csv supplies lines, starters, rest and scores, and is the second
// opinion on kickoffs. data/schedules/YYYY.json stands in when ESPN is down.

const ESPN_API = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard'
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

type Status = Game['status']

// ---------- Weeks and rounds ----------

const ROUNDS = ['Wild Card', 'Divisional', 'Conference Championship', 'Super Bowl'] as const

// nflverse numbers playoff weeks on from the regular season: 19 to 22 since 2021.
export const superBowlWeek = (season: number) => finalRegularWeek(season) + ROUNDS.length

export function roundLabel(season: number, week: number): string {
  return ROUNDS[week - finalRegularWeek(season) - 1] ?? `Week ${week}`
}

// ---------- Times ----------

const EASTERN = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
})

function easternParts(iso: string): { date: string; time: string } {
  const part = Object.fromEntries(EASTERN.formatToParts(new Date(iso)).map(({ type, value }) => [type, value]))
  return { date: `${part.year}-${part.month}-${part.day}`, time: `${part.hour}:${part.minute}` }
}

export function easternToIso(date: string, time: string): string {
  for (const offset of ['-05:00', '-04:00']) {
    const parsed = Date.parse(`${date}T${time.padStart(5, '0')}:00${offset}`)
    if (Number.isNaN(parsed)) break
    const iso = new Date(parsed).toISOString()
    const back = easternParts(iso)
    if (back.date === date && back.time === time.padStart(5, '0')) return iso
  }
  throw new Error(`Not a date and time: ${date} ${time}`)
}

// How a game with a known date and no time is written everywhere in this app.
const dateOnly = (date: string) => easternToIso(date, '00:00')

const easternText = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
})
const kickoffText = (iso: string) => `${easternText.format(new Date(iso))} ET`

// ---------- ESPN ----------

const EspnSeason = z.object({ year: z.number().optional(), type: z.number().optional() }).optional()
const EspnPayload = z.object({
  season: EspnSeason,
  week: z.object({ number: z.number().optional() }).optional(),
  events: z.array(z.unknown()),
})
const EspnEvent = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  name: z.string().optional(),
  date: z.string().optional(),
  season: EspnSeason,
  week: z.object({ number: z.number().optional() }).optional(),
  competitions: z.array(z.object({
    date: z.string().optional(),
    timeValid: z.boolean().optional(),
    neutralSite: z.boolean().optional(),
    venue: z.object({ fullName: z.string().optional() }).nullish(),
    notes: z.array(z.object({ headline: z.string().optional() })).nullish(),
    status: z.object({
      type: z.object({ name: z.string().optional(), state: z.string().optional(), completed: z.boolean().optional() }).optional(),
    }).optional(),
    competitors: z.array(z.object({
      homeAway: z.string(),
      team: z.object({ abbreviation: z.string().optional() }).optional(),
    })),
  })).min(1),
})

export type EspnGame = {
  week: number // nflverse numbering
  away: TeamCode
  home: TeamCode
  kickoff: string
  neutral: boolean
  status: Status
  venue?: string
}

const ESPN_CODES: Record<string, TeamCode> = { WSH: 'WAS', LA: 'LAR', JAC: 'JAX' }
const espnTeam = (code?: string): TeamCode | null => {
  const team = code ? ESPN_CODES[code] ?? code : ''
  return isTeamCode(team) ? team : null
}

function espnStatus(type?: { name?: string; state?: string; completed?: boolean }): Status {
  if (type?.name === 'STATUS_CANCELED') return 'canceled'
  if (type?.name === 'STATUS_POSTPONED') return 'postponed'
  if (type?.completed) return 'final'
  return type?.state === 'in' ? 'live' : 'scheduled'
}

// By name first: ESPN gives the Pro Bowl a playoff week of its own, so the
// Super Bowl's number is not reliable. Returns null for the Pro Bowl.
function postseasonRound(headline: string, espnWeek: number): number | null {
  if (/pro bowl/i.test(headline)) return null
  if (/super bowl/i.test(headline)) return 4
  if (/championship/i.test(headline)) return 3
  if (/divisional/i.test(headline)) return 2
  if (/wild ?card/i.test(headline)) return 1
  return espnWeek >= 4 ? 4 : espnWeek
}

export type EspnRequest = { season: number; type: 2 | 3; week: number }

// Throws when the answer as a whole is wrong. A single odd event is skipped and
// described in `skipped`.
export function parseEspnScoreboard(payload: unknown, request: EspnRequest): { games: EspnGame[]; skipped: string[] } {
  const body = EspnPayload.parse(payload)
  const wrong = (season: z.infer<typeof EspnSeason>, week?: { number?: number }) =>
    (season?.year ?? request.season) !== request.season
    || (season?.type ?? request.type) !== request.type
    || (week?.number ?? request.week) !== request.week
  if (wrong(body.season, body.week)) {
    throw new Error(`ESPN answered for season ${body.season?.year} type ${body.season?.type} week ${body.week?.number}`)
  }
  const games: EspnGame[] = []
  const skipped: string[] = []
  for (const raw of body.events) {
    const parsed = EspnEvent.safeParse(raw)
    if (!parsed.success) {
      skipped.push(`ESPN event not understood: ${parsed.error.issues[0].path.join('.')} ${parsed.error.issues[0].message}`)
      continue
    }
    const event = parsed.data
    const competition = event.competitions[0]
    const label = event.name ?? `event ${event.id}`
    if (wrong(event.season, event.week)) {
      skipped.push(`${label}: belongs to another week`)
      continue
    }
    const headline = competition.notes?.map(note => note.headline ?? '').join(' ') ?? ''
    let week = request.week
    if (request.type === 3) {
      const round = postseasonRound(`${headline} ${event.name ?? ''}`, request.week)
      if (round === null) continue
      week = finalRegularWeek(request.season) + round
    }
    const side = (homeAway: string) =>
      espnTeam(competition.competitors.find(entry => entry.homeAway === homeAway)?.team?.abbreviation)
    const away = side('away')
    const home = side('home')
    if (!away || !home || away === home) {
      skipped.push(`${roundLabel(request.season, week)}: ${label} has no confirmed matchup yet`)
      continue
    }
    const at = Date.parse(competition.date ?? event.date ?? '')
    if (Number.isNaN(at)) {
      skipped.push(`${label}: no usable date`)
      continue
    }
    const iso = new Date(at).toISOString()
    games.push({
      week, away, home,
      kickoff: competition.timeValid === false ? dateOnly(easternParts(iso).date) : iso,
      neutral: competition.neutralSite ?? false,
      status: espnStatus(competition.status?.type),
      venue: competition.venue?.fullName || undefined,
    })
  }
  return { games, skipped }
}

// ESPN requests that cover one nflverse week. The Super Bowl is playoff week 5
// when the Pro Bowl takes 4, so ask for both.
export function espnRequests(season: number, week: number): EspnRequest[] {
  const round = week - finalRegularWeek(season)
  if (round <= 0) return [{ season, type: 2, week }]
  return (round === ROUNDS.length ? [4, 5] : [round]).map(number => ({ season, type: 3, week: number }))
}

export type EspnResult = { games: EspnGame[]; skipped: string[]; weeks: Set<number>; fetchedAt: string; errors: string[] }

export async function fetchEspn(season: number, weeks: number[], fetcher: typeof fetch = fetch): Promise<EspnResult> {
  const result: EspnResult = { games: [], skipped: [], weeks: new Set(), fetchedAt: new Date().toISOString(), errors: [] }
  const load = async (request: EspnRequest) => {
    const url = `${ESPN_API}?dates=${season}&seasontype=${request.type}&week=${request.week}`
    let last: unknown
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetcher(url, { signal: AbortSignal.timeout(15_000) })
        if (!response.ok) throw new Error(`ESPN answered ${response.status}`)
        return parseEspnScoreboard(await response.json(), request)
      } catch (error) {
        last = error
      }
    }
    throw last
  }
  await Promise.all(weeks.map(async week => {
    const answers = await Promise.allSettled(espnRequests(season, week).map(load))
    for (const answer of answers) {
      if (answer.status === 'rejected') {
        result.errors.push(`${roundLabel(season, week)}: ${answer.reason instanceof Error ? answer.reason.message : answer.reason}`)
        continue
      }
      result.games.push(...answer.value.games)
      result.skipped.push(...answer.value.skipped)
    }
    // An answer with nothing in it does not count as coverage in the regular season.
    const answered = answers.filter(answer => answer.status === 'fulfilled')
    if (answered.some(answer => answer.value.games.length) || (week > finalRegularWeek(season) && answered.length === answers.length)) {
      result.weeks.add(week)
    }
  }))
  return result
}

// ---------- Saved schedule and games.csv ----------

const SavedSchedule = z.object({
  season: z.number(),
  imported_at: z.string().datetime({ offset: true }),
  games: z.array(z.object({
    week: z.number().int(),
    away_team: TeamCodeSchema,
    home_team: TeamCodeSchema,
    kickoff: z.string().datetime({ offset: true }),
    neutral_site: z.boolean(),
    status: GameStatusSchema,
    venue: z.string().optional(),
  })),
})
export type SavedSchedule = z.infer<typeof SavedSchedule>

export async function readSavedSchedule(season: number, root = process.cwd()): Promise<SavedSchedule | null> {
  const text = await readFile(path.join(root, 'data', 'schedules', `${season}.json`), 'utf8').catch(() => null)
  if (text === null) return null
  const parsed = SavedSchedule.safeParse(JSON.parse(text))
  if (parsed.success && parsed.data.season === season) return parsed.data
  throw new Error(`data/schedules/${season}.json is not a valid schedule`)
}

// A row of the `games` table in pipeline/store.ts.
export type NflverseGame = {
  week: number
  gameday: string
  gametime: string | null
  away_team: TeamCode
  home_team: TeamCode
  away_score: number | null
  home_score: number | null
  location: string | null
  stadium: string | null
  home_spread: number | null
  total_line: number | null
  away_rest: number | null
  home_rest: number | null
  away_qb_id: string | null
  home_qb_id: string | null
  away_qb_name: string | null
  home_qb_name: string | null
}

export const NFLVERSE_GAME_COLUMNS = [
  'week', 'gameday', 'gametime', 'away_team', 'home_team', 'away_score', 'home_score', 'location', 'stadium',
  'home_spread', 'total_line', 'away_rest', 'home_rest', 'away_qb_id', 'home_qb_id', 'away_qb_name', 'home_qb_name',
].join(', ')

// games.csv lists every game of an unscheduled week at 13:00 on Sunday. Such a
// week has no lines or starters, or has every game at the very same time.
export function placeholderWeeks(games: NflverseGame[]): Set<number> {
  const weeks = new Set<number>()
  for (const week of new Set(games.map(game => game.week))) {
    const rows = games.filter(game => game.week === week)
    const blank = rows.every(row => row.home_spread === null && row.total_line === null && !row.away_qb_id && !row.home_qb_id)
    const same = rows.length > 2 && new Set(rows.map(row => `${row.gameday} ${row.gametime}`)).size === 1
    if (blank || same) weeks.add(week)
  }
  return weeks
}

// ---------- One schedule out of three ----------

type KickoffSource = 'espn' | 'saved' | 'nflverse'
const SOURCE_NAME: Record<KickoffSource, string> = { espn: 'ESPN', saved: 'our saved schedule', nflverse: 'nflverse' }

export type PlannedGame = ScheduledGame & { week: number; kickoffSource: KickoffSource; conflict: string | null }

const LINE_SOURCE = 'nflverse (closing or latest line)'

export function mergeSchedule(params: {
  saved: SavedSchedule | null
  nflverse: NflverseGame[]
  nflverseFetchedAt: string
  espn: EspnGame[]
}): PlannedGame[] {
  const { saved, nflverse, nflverseFetchedAt, espn } = params
  const placeholders = placeholderWeeks(nflverse)
  const espnWeeks = new Set(espn.map(game => game.week))
  type Entry = { week: number; espn?: EspnGame; saved?: SavedSchedule['games'][number]; row?: NflverseGame }
  const entries = new Map<string, Entry>()
  // Either order of teams is the same game.
  const add = (week: number, a: TeamCode, b: TeamCode, part: Partial<Entry>) => {
    const id = `${week}|${[a, b].sort().join('|')}`
    entries.set(id, { week, ...entries.get(id), ...part })
  }
  for (const row of nflverse) add(row.week, row.away_team, row.home_team, { row })
  for (const game of saved?.games ?? []) add(game.week, game.away_team, game.home_team, { saved: game })
  for (const game of espn) add(game.week, game.away, game.home, { espn: game })

  return [...entries.values()].map(entry => {
    const { week, row } = entry
    // Lines, rest and starters are written for the nflverse home team, so it decides who is home.
    const home = row?.home_team ?? entry.espn?.home ?? entry.saved!.home_team
    const away = row?.away_team ?? entry.espn?.away ?? entry.saved!.away_team

    const times: [KickoffSource, string][] = []
    if (entry.espn) times.push(['espn', entry.espn.kickoff])
    if (entry.saved) times.push(['saved', new Date(entry.saved.kickoff).toISOString()])
    if (row) {
      const known = row.gametime && !placeholders.has(week)
      times.push(['nflverse', known ? easternToIso(row.gameday, row.gametime!) : dateOnly(row.gameday)])
    }
    // A missing time (midnight Eastern) never replaces a real one.
    const [kickoffSource, kickoff] = times.find(([, time]) => !isKickoffTbd(time)) ?? times[0]
    const second = times.find(([source]) => source === 'nflverse')?.[1]
    const conflict = second && !isKickoffTbd(second) && Date.parse(second) !== Date.parse(kickoff)
      ? `The kickoff shown, ${kickoffText(kickoff)}, comes from ${SOURCE_NAME[kickoffSource]}. nflverse lists ${kickoffText(second)}.`
      : null

    // ESPN answered for this week but left this game out. Say so rather than pass the time off as ESPN's.
    const unlisted = !entry.espn && espnWeeks.has(week)
      ? `ESPN did not list this game, so its kickoff comes from ${SOURCE_NAME[kickoffSource]}.`
      : null

    // Rest is counted to the nflverse date; follow the game if it moved.
    const moved = row ? Math.round((Date.parse(easternParts(kickoff).date) - Date.parse(row.gameday)) / DAY_MS) : 0
    const rest = (days: number | null | undefined) => days === null || days === undefined ? null : Math.max(0, days + moved)
    const starter = (id?: string | null, name?: string | null) => id && name ? { id, name } : null
    const played = typeof row?.home_score === 'number' && typeof row.away_score === 'number'
    const plausible = typeof row?.home_spread === 'number' && typeof row.total_line === 'number'
      && Math.abs(row.home_spread) <= 30 && row.total_line >= 20 && row.total_line <= 80
    const venueName = entry.espn?.venue ?? entry.saved?.venue ?? row?.stadium ?? undefined

    return {
      week, away, home, kickoff, kickoffSource, conflict,
      neutral: entry.espn?.neutral ?? entry.saved?.neutral_site ?? row?.location === 'Neutral',
      status: played ? 'final' : entry.espn?.status ?? entry.saved?.status ?? 'scheduled',
      venue: getVenue(venueName),
      venueName,
      line: plausible
        ? { home_spread: row!.home_spread! + 0, total: row!.total_line!, source: LINE_SOURCE, as_of: nflverseFetchedAt }
        : null,
      awayStarter: starter(row?.away_qb_id, row?.away_qb_name),
      homeStarter: starter(row?.home_qb_id, row?.home_qb_name),
      awayRest: rest(row?.away_rest),
      homeRest: rest(row?.home_rest),
      notes: [unlisted, conflict].filter((note): note is string => note !== null),
    } satisfies PlannedGame
  }).sort((a, b) => a.week - b.week || Date.parse(a.kickoff) - Date.parse(b.kickoff) || a.home.localeCompare(b.home))
}

// ---------- Which week ----------

// The newest season with a game already played or starting within two weeks.
export function currentSeason(games: { season: number; gameday: string }[], now: Date): number {
  const limit = now.getTime() + 14 * DAY_MS
  const seasons = games.filter(game => Date.parse(game.gameday) <= limit).map(game => game.season)
  if (!seasons.length) throw new Error('games.csv has no season that has started')
  return seasons.reduce((a, b) => Math.max(a, b))
}

export type WeekChoice = {
  week: number
  // current: has a game still to finish. waiting: all known games are done and
  // the next matchups are not set. over: the Super Bowl has been played.
  phase: 'current' | 'waiting' | 'over'
}

export function chooseWeek(season: number, games: PlannedGame[], now: Date): WeekChoice {
  if (!games.length) throw new Error(`No games found for season ${season}`)
  const open = games.filter(game =>
    game.status !== 'postponed' && game.status !== 'canceled' && gameWindowEnd(game.kickoff) >= now.getTime())
  if (open.length) return { week: Math.min(...open.map(game => game.week)), phase: 'current' }
  const week = Math.max(...games.map(game => game.week))
  if (week < superBowlWeek(season)) return { week, phase: 'waiting' }
  // Keep refreshing for two days so the final result is recorded.
  const end = Math.max(...games.filter(game => game.week === week).map(game => gameWindowEnd(game.kickoff)))
  return { week, phase: now.getTime() > end + 2 * DAY_MS ? 'over' : 'waiting' }
}
