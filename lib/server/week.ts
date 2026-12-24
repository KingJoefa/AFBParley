import bundled from '@/data/week.json'
import { WeekFileSchema, type WeekFile, type WeekGame, type WeekResponse } from '@/engine/contracts'

const PUBLISHED_URL = 'https://raw.githubusercontent.com/KingJoefa/AFBParley/data/week.json'
const TIMEOUT_MS = 3_000
const MEMORY_MS = 5 * 60_000
const RETRY_MS = 30_000
const HOUR_MS = 3_600_000
// The job runs several times a day, so a day without one means something broke.
const STALE_HOURS = 24

let published: { file: WeekFile | null; readAt: number } | null = null

// `no-store`: Next's revalidation serves the old copy first, which on a quiet
// site can be days old.
async function readPublished(now: number): Promise<WeekFile | null> {
  const keepFor = published?.file ? MEMORY_MS : RETRY_MS
  if (published && now - published.readAt < keepFor) return published.file
  let file: WeekFile | null = null
  try {
    const response = await fetch(process.env.SWANTAIL_WEEK_URL ?? PUBLISHED_URL, {
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`status ${response.status}`)
    file = WeekFileSchema.parse(await response.json())
  } catch (error) {
    console.error('Published week file is unavailable:', error instanceof Error ? error.name : 'unknown')
    file = published?.file ?? null
  }
  published = { file, readAt: now }
  return file
}

export async function loadWeek(now = Date.now()): Promise<WeekResponse> {
  const fallback = WeekFileSchema.parse(bundled)
  const remote = await readPublished(now)
  const useRemote = remote !== null && Date.parse(remote.generated_at) >= Date.parse(fallback.generated_at)
  const week = useRemote ? remote : fallback
  const age = Math.max(0, (now - Date.parse(week.generated_at)) / HOUR_MS)
  return { week, origin: useRemote ? 'published' : 'bundled', age_hours: age, stale: age > STALE_HOURS, scripts: Boolean(process.env.ANTHROPIC_API_KEY) }
}

export async function findGame(gameId: string): Promise<WeekGame | null> {
  const { week } = await loadWeek()
  return week.games.find(item => item.game.game_id === gameId) ?? null
}
