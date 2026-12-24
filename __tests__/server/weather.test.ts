import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import sample from '@/engine/sample-week.json'
import { WeatherSchema, WeekFileSchema, type WeekGame } from '@/engine/contracts'
import { clearWeatherCache, getWeather } from '@/lib/server/weather'

const base = WeekFileSchema.parse(sample).games[0]
const NOW = new Date('2026-12-24T12:00:00Z')
const KICKOFF = '2026-12-25T18:00:00.000Z'
const HOURLY = 'https://api.weather.gov/gridpoints/PHI/1,1/forecast/hourly'
const GRID = 'https://api.weather.gov/gridpoints/PHI/1,1'

const make = (change: Partial<WeekGame> = {}, game: Partial<WeekGame['game']> = {}): WeekGame =>
  ({ ...base, ...change, game: { ...base.game, kickoff: KICKOFF, ...game } })
const roofed = (roof: NonNullable<WeekGame['venue']>['roof']) => make({ venue: { ...base.venue!, roof } })

const period = (hour: number, temperature: number, windSpeed: string, chance: number | null, shortForecast: string) => ({
  startTime: `2026-12-25T${hour}:00:00+00:00`, endTime: `2026-12-25T${hour + 1}:00:00+00:00`,
  temperature, temperatureUnit: 'F', windSpeed, shortForecast, probabilityOfPrecipitation: { value: chance },
})
const PERIODS = [
  period(17, 90, '50 mph', 100, 'Before kickoff'),
  period(18, 40, '10 mph', 10, 'Cloudy'),
  period(19, 38, '10 to 15 mph', 70, 'Light Rain'),
  period(20, 36, '12 mph', 40, 'Chance Light Rain'),
  period(21, 90, '50 mph', 100, 'After the game'),
]
const span = (hours: string, value: number | null) => ({ validTime: `2026-12-25T${hours}`, value })
const GRID_BODY = {
  updateTime: '2026-12-24T11:00:00+00:00',
  temperature: { uom: 'wmoUnit:degC', values: [span('10:00:00+00:00/PT8H', 30), span('18:00:00+00:00/PT1H', 2), span('19:00:00+00:00/P1DT2H', 0)] },
  windSpeed: { uom: 'wmoUnit:km_h-1', values: [span('10:00:00+00:00/PT8H', 90), span('18:00:00+00:00/PT2H', 14.8), span('20:00:00+00:00/PT1H', 20.4), span('21:00:00+00:00/PT5H', 90)] },
  windGust: { uom: 'wmoUnit:km_h-1', values: [span('10:00:00+00:00/PT8H', 100), span('18:00:00+00:00/P1D', 40.2)] },
  probabilityOfPrecipitation: { uom: 'wmoUnit:percent', values: [span('18:00:00+00:00/PT2H', 65), span('20:00:00+00:00/PT1H', null)] },
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
type Reply = () => Response | Promise<Response>
let replies: { point: Reply; hourly: Reply; grid: Reply }
const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
  url.includes('/points/') ? replies.point() : url === HOURLY ? replies.hourly() : replies.grid())

beforeEach(() => {
  clearWeatherCache()
  fetchMock.mockClear()
  replies = {
    point: () => json({ properties: { forecastHourly: HOURLY, forecastGridData: GRID } }),
    hourly: () => json({ properties: { updateTime: '2026-12-24T10:00:00+00:00', periods: PERIODS } }),
    grid: () => json({ properties: GRID_BODY }),
  }
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('getWeather', () => {
  it('sums up the hours of play from the newer grid: average temperature, worst wind and rain', async () => {
    const { weather, note } = await getWeather(make(), NOW)
    expect(WeatherSchema.parse(weather)).toEqual({
      temperature_f: 33, wind_mph: 13, gust_mph: 25, precipitation_probability: 65, summary: 'Light Rain',
      forecast_at: '2026-12-24T11:00:00+00:00', source_url: HOURLY,
    })
    expect(note).toBeNull()
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>
    expect(headers['User-Agent']).toBe('Swantail/1.0 (https://github.com/KingJoefa/AFBParley)')
  })

  it.each([
    ['indoors', roofed('enclosed'), 'Indoors, weather is not a factor.'],
    ['kickoff not set', make({ kickoff_tbd: true }), 'not set a kickoff time'],
    ['too far out', make({}, { kickoff: '2027-01-01T18:00:00.000Z' }), 'more than 7 days away'],
    ['kicked off', make({}, { kickoff: NOW.toISOString() }), 'already started'],
    ['live', make({}, { status: 'live' }), 'already started'],
    ['final', make({}, { status: 'final' }), 'is over'],
    ['postponed', make({}, { status: 'postponed' }), 'not going ahead'],
    ['London', make({ venue: { ...base.venue!, latitude: 51.6, longitude: -0.07 } }), 'outside the United States'],
    ['unknown stadium', make({ venue: null }), 'not in our list'],
  ])('explains without calling the service: %s', async (_, game, reason) => {
    const result = await getWeather(game, NOW)
    expect(result.weather).toBeNull()
    expect(result.note).toContain(reason)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('fetches for a retractable roof but says it may close', async () => {
    const { weather, note } = await getWeather(roofed('retractable'), NOW)
    expect(weather).not.toBeNull()
    expect(note).toContain('roof can close')
  })

  it('treats a refused location as outside the United States', async () => {
    replies.point = () => json({}, 404)
    expect((await getWeather(make(), NOW)).note).toContain('outside the United States')
  })

  it.each([
    ['fails', () => json({}, 500)],
    ['is older', () => json({ properties: { ...GRID_BODY, updateTime: '2026-12-24T09:00:00+00:00' } })],
    ['has no wind', () => json({ properties: { ...GRID_BODY, windSpeed: { uom: 'wmoUnit:km_h-1', values: [] } } })],
    ['uses an unknown unit', () => json({ properties: { ...GRID_BODY, temperature: { ...GRID_BODY.temperature, uom: 'wmoUnit:K' } } })],
  ])('falls back to the hourly forecast when the grid %s', async (_, reply) => {
    replies.grid = reply
    expect((await getWeather(make(), NOW)).weather).toEqual({
      temperature_f: 38, wind_mph: 15, gust_mph: null, precipitation_probability: 70, summary: 'Light Rain',
      forecast_at: '2026-12-24T10:00:00+00:00', source_url: HOURLY,
    })
  })

  it('says when no hour covers kickoff', async () => {
    replies.hourly = () => json({ properties: { periods: PERIODS.slice(2) } })
    expect((await getWeather(make(), NOW)).note).toContain('no hourly forecast covering kickoff')
  })

  it('reuses a forecast for an hour, and shares one request between callers', async () => {
    await Promise.all([getWeather(make(), NOW), getWeather(make(), NOW)])
    await getWeather(make(), new Date(NOW.getTime() + 59 * 60_000))
    expect(fetchMock).toHaveBeenCalledTimes(3)
    await getWeather(make(), new Date(NOW.getTime() + 61 * 60_000))
    expect(fetchMock).toHaveBeenCalledTimes(6)
  })

  it.each([
    ['error status', () => json({}, 503)],
    ['timeout', () => Promise.reject(new DOMException('Timed out', 'TimeoutError'))],
    ['unexpected shape', () => json({ properties: {} })],
    ['link to another site', () => json({ properties: { forecastHourly: 'https://example.com/x' } })],
  ])('reports a failure and retries within minutes: %s', async (_, reply) => {
    const working = replies.point
    replies.point = reply
    expect((await getWeather(make(), NOW)).note).toContain('did not answer')
    replies.point = working
    expect((await getWeather(make(), new Date(NOW.getTime() + 60_000))).weather).toBeNull()
    expect((await getWeather(make(), new Date(NOW.getTime() + 4 * 60_000))).weather).not.toBeNull()
  })
})
