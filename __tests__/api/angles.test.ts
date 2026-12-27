import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WeekFileSchema } from '@/engine/contracts'
import sample from '@/engine/sample-week.json'
import { AnglesResponseSchema } from '@/lib/angles'

vi.mock('@/lib/server/weather', () => ({ getWeather: async () => ({ weather: null, note: 'No forecast in tests.' }) }))
vi.mock('@/lib/server/week', () => ({
  findGame: async (id: string) => WeekFileSchema.parse(sample).games.find(item => item.game.game_id === id) ?? null,
}))

const angles = await import('@/app/api/angles/route')
const findings = await import('@/app/api/game/route')

const ID = '2026-wk16-SF-at-KC'
const kickoff = Date.parse(WeekFileSchema.parse(sample).games.find(item => item.game.game_id === ID)!.game.kickoff)
const get = async (route: { GET: (request: Request) => Promise<Response> }, id: string) => {
  const response = await route.GET(new Request(`http://localhost/api?id=${id}`))
  return { status: response.status, body: await response.json() }
}

beforeEach(() => { vi.useFakeTimers({ now: kickoff - 3_600_000, toFake: ['Date'] }) })

describe('GET /api/angles', () => {
  it('returns the opinions for one game', async () => {
    const { status, body } = await get(angles, ID)
    expect(status).toBe(200)
    expect(AnglesResponseSchema.parse(body).angles).toHaveLength(11)
  })

  it('returns none after kickoff', async () => {
    vi.setSystemTime(kickoff + 1)
    expect(await get(angles, ID)).toEqual({ status: 200, body: { angles: [] } })
  })

  it('refuses an unknown game', async () => {
    expect((await get(angles, '2026-wk16-KC-at-SF')).status).toBe(404)
  })

  it('leaves the findings alone', async () => {
    const shown = (await get(angles, ID)).body.angles
    const text = JSON.stringify((await get(findings, ID)).body)
    expect(text).not.toMatch(/Koalaty|opinion/i)
    for (const angle of shown) expect(text).not.toContain(angle.claim)
  })
})
