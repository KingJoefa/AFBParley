import { beforeEach, describe, expect, it, vi } from 'vitest'
import bundled from '@/data/week.json'

const HOUR = 3_600_000
const built = Date.parse(bundled.generated_at)
const later = (hours: number) => new Date(built + hours * HOUR).toISOString()

let load: typeof import('@/lib/server/week').loadWeek
const fetchMock = vi.fn()

beforeEach(async () => {
  vi.resetModules()
  vi.stubGlobal('fetch', fetchMock.mockReset())
  vi.spyOn(console, 'error').mockImplementation(() => {})
  load = (await import('@/lib/server/week')).loadWeek
})

const publish = (generated_at: string) => fetchMock.mockResolvedValue(Response.json({ ...bundled, generated_at }))

describe('loadWeek', () => {
  it('uses the published file when it is newer', async () => {
    publish(later(2))
    expect(await load(built + 3 * HOUR)).toMatchObject({ origin: 'published', age_hours: 1, stale: false })
  })

  it('uses the bundled file when the published one is older', async () => {
    publish(later(-2))
    expect((await load(built)).origin).toBe('bundled')
  })

  it.each([
    ['is unreachable', () => fetchMock.mockRejectedValue(new Error('down'))],
    ['is missing', () => fetchMock.mockResolvedValue(new Response('', { status: 404 }))],
    ['is malformed', () => fetchMock.mockResolvedValue(Response.json({ games: [] }))],
  ])('falls back when the published file %s', async (_name, arrange) => {
    arrange()
    expect((await load(built)).origin).toBe('bundled')
  })

  it('flags data older than a day', async () => {
    publish(later(1))
    expect((await load(built + 30 * HOUR)).stale).toBe(true)
  })

  it('keeps the last good file through a later outage', async () => {
    publish(later(1))
    await load(built + HOUR)
    fetchMock.mockRejectedValue(new Error('down'))
    expect((await load(built + 2 * HOUR)).origin).toBe('published')
  })
})
