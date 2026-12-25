import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { WeekGame } from '@/engine/contracts'
import { AngleFileSchema, type Angle, type AngleFile } from '@/lib/angles'

const PUBLISHED = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' })

const weekFolder = (season: number, week: number) =>
  path.join(process.cwd(), 'angles', `${season}-wk${String(week).padStart(2, '0')}`)

// Most weeks have no folder, which is not an error.
async function listFiles(folder: string): Promise<string[]> {
  try {
    return (await readdir(folder)).filter(name => name.endsWith('.json')).sort()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Angles folder is unreadable')
    return []
  }
}

async function readAngleFile(folder: string, name: string): Promise<AngleFile | null> {
  try {
    return AngleFileSchema.parse(JSON.parse(await readFile(path.join(folder, name), 'utf8')))
  } catch (error) {
    console.error(`Angles file ${name} is skipped:`, error instanceof Error ? error.name : 'unknown')
    return null
  }
}

// "Amon-Ra St. Brown" and "Joe Milton III" as other people write them.
const plain = (value: string) => ` ${value
  .normalize('NFD')
  .toLowerCase()
  .replace(/[\u0300-\u036f.'’]/g, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()
  .replace(/ (jr|sr|ii|iii|iv|v)$/, '')} `

function listedPlayers({ home, away }: WeekGame): Map<string, string> {
  const listed = new Map<string, string>()
  for (const side of [away, home]) {
    for (const injury of side.injuries) listed.set(injury.player, injury.status)
    if (side.quarterback && side.quarterback.report_status !== 'none') {
      listed.set(side.quarterback.name, side.quarterback.report_status)
    }
  }
  return listed
}

// The week file does not say when a report was filed, only that this week's exists.
// Sources publish before the final reports, so an existing report counts as newer.
function injuryFlag(angle: AngleFile['angles'][number], item: WeekGame): string | null {
  const text = [angle.claim, angle.mechanism, angle.condition ?? '', ...angle.stats_cited].map(plain).join('|')
  const named = [...listedPlayers(item)].filter(([player]) => text.includes(plain(player)))
  if (!named.length && !item.home.injury_report && !item.away.injury_report) return null
  return ['May be outdated: check injuries.', ...named.map(([player, status]) => `${player} is now listed ${status}.`)].join(' ')
}

/** Opinions about one game, ready to show. Empty once it kicks off, or when no valid file covers it. */
export async function loadAngles(item: WeekGame, now: number, folderFor = weekFolder): Promise<Angle[]> {
  const { game } = item
  // The week file can lag, so the clock counts as well as the status.
  if (game.status !== 'scheduled' || now >= Date.parse(game.kickoff)) return []

  const folder = folderFor(game.season, game.week)
  const files = await Promise.all((await listFiles(folder)).map(name => readAngleFile(folder, name)))
  return files
    .filter(file => file !== null)
    .filter(file => file.season === game.season && file.week === game.week
      && file.away === game.away_team && file.home === game.home_team)
    .flatMap(file => file.angles.map(angle => ({
      label: `Opinion: ${file.show}, ${PUBLISHED.format(new Date(file.published))}`,
      claim: angle.claim,
      mechanism: angle.mechanism,
      condition: angle.condition,
      injury_flag: injuryFlag(angle, item),
    })))
}
