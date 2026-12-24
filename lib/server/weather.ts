import { z } from 'zod'
import type { Weather, WeekGame } from '@/engine/contracts'

// Kickoff forecast from the US National Weather Service, fetched on request.
// `note` is a finished sentence: why there is no forecast, or what to keep in
// mind about one (a roof that may close).
export type WeatherResult = { weather: Weather | null; note: string | null }

const HOUR_MS = 60 * 60 * 1000
const PLAY_MS = 3 * HOUR_MS
const HORIZON_DAYS = 7
const TIMEOUT_MS = 4000
const KEEP_MS = HOUR_MS
const KEEP_FAILURE_MS = 3 * 60 * 1000
const POINT_REVALIDATE_SECONDS = 24 * 60 * 60
const KMH_TO_MPH = 0.621371

const HEADERS = {
  Accept: 'application/geo+json',
  'User-Agent': 'Swantail/1.0 (https://github.com/KingJoefa/AFBParley)',
}

const NOTES = {
  indoors: 'Indoors, weather is not a factor.',
  roofMayClose: 'This is the forecast outside. The roof can close in bad weather.',
  over: 'The game is over, so there is no forecast to show.',
  started: 'The game has already started, so there is no forecast to show.',
  off: 'This game is not going ahead as scheduled, so there is no forecast to show.',
  noVenue: 'The stadium is not in our list, so we cannot look up its weather.',
  abroad: 'The game is outside the United States, which the National Weather Service does not cover.',
  tbd: 'The league has not set a kickoff time, so there is no forecast yet.',
  tooFar: `Kickoff is more than ${HORIZON_DAYS} days away, too far out for an hourly forecast.`,
  notCovered: 'The National Weather Service has no hourly forecast covering kickoff.',
  failed: 'The National Weather Service did not answer, so the forecast is missing for now.',
}

const DateTime = z.string().datetime({ offset: true })
const PointSchema = z.object({
  properties: z.object({ forecastHourly: z.string().url(), forecastGridData: z.string().url().nullish() }),
})
const HourlySchema = z.object({
  properties: z.object({
    updateTime: DateTime.nullish(),
    generatedAt: DateTime.nullish(),
    periods: z.array(z.object({
      startTime: DateTime,
      endTime: DateTime,
      temperature: z.number(),
      temperatureUnit: z.string(),
      probabilityOfPrecipitation: z.object({ value: z.number().nullable() }).nullish(),
      windSpeed: z.string(),
      shortForecast: z.string(),
    })),
  }),
})
const SeriesSchema = z.object({
  uom: z.string().nullish(),
  values: z.array(z.object({ validTime: z.string(), value: z.number().nullable() })),
})
const GridSchema = z.object({
  properties: z.object({
    updateTime: DateTime,
    temperature: SeriesSchema,
    windSpeed: SeriesSchema,
    windGust: SeriesSchema,
    probabilityOfPrecipitation: SeriesSchema,
  }),
})
type Grid = z.infer<typeof GridSchema>['properties']

// The point lookup answers 404 for places the service does not cover.
class NotCovered extends Error {}

async function getJson(url: string, cache: RequestInit): Promise<unknown> {
  // Only ever follow links back to the same service.
  if (new URL(url).origin !== 'https://api.weather.gov') throw new Error(`Unexpected forecast address: ${url}`)
  const response = await fetch(url, { ...cache, headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (response.status === 404 && url.includes('/points/')) throw new NotCovered()
  if (!response.ok) throw new Error(`National Weather Service returned ${response.status}`)
  return response.json()
}

// "10 mph" or "10 to 15 mph" -> the highest number.
const windMph = (text: string): number | null => {
  const speeds = [...text.matchAll(/\d+(?:\.\d+)?/g)].map(match => Number(match[0]))
  return speeds.length ? Math.max(...speeds) : null
}

// "2026-12-24T03:00:00+00:00/PT3H" or ".../P1DT6H" -> [start, end)
function interval(validTime: string): [number, number] | null {
  const match = /^(.+)\/P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(validTime)
  const start = match ? Date.parse(match[1]) : NaN
  if (!match || Number.isNaN(start)) return null
  const hours = Number(match[2] ?? 0) * 24 + Number(match[3] ?? 0) + Number(match[4] ?? 0) / 60
  return [start, start + hours * HOUR_MS]
}

const TO_US_UNITS: Record<string, (value: number) => number> = {
  'wmoUnit:degC': value => value * 1.8 + 32,
  'wmoUnit:km_h-1': value => value * KMH_TO_MPH,
  'wmoUnit:percent': value => value,
}

// The value in force at each of the given times. Hours without one are left out.
function readings(series: z.infer<typeof SeriesSchema>, times: number[]): number[] {
  const convert = TO_US_UNITS[series.uom ?? '']
  if (!convert) return []
  const spans = series.values.flatMap(entry => {
    const span = interval(entry.validTime)
    return span && entry.value !== null ? [{ start: span[0], end: span[1], value: convert(entry.value) }] : []
  })
  return times.flatMap(time => spans.filter(span => span.start <= time && time < span.end).slice(0, 1).map(span => span.value))
}

const average = (values: number[]) => Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
const highest = (values: number[]) => (values.length ? Math.round(Math.max(...values)) : null)

async function forecast(venue: { latitude: number; longitude: number }, kickoff: number, now: Date): Promise<Weather | null> {
  const point = PointSchema.parse(await getJson(
    `https://api.weather.gov/points/${venue.latitude},${venue.longitude}`,
    { next: { revalidate: POINT_REVALIDATE_SECONDS } },
  )).properties
  // The grid is a bonus: any trouble with it leaves the hourly forecast.
  const [hourly, grid] = await Promise.all([
    getJson(point.forecastHourly, { cache: 'no-store' }).then(body => HourlySchema.parse(body).properties),
    point.forecastGridData
      ? getJson(point.forecastGridData, { cache: 'no-store' }).then(
        (body): Grid | null => GridSchema.safeParse(body).data?.properties ?? null, () => null)
      : null,
  ])
  const end = kickoff + PLAY_MS
  const hours = hourly.periods.filter(period => Date.parse(period.startTime) < end && Date.parse(period.endTime) > kickoff)
  if (!hours.some(period => Date.parse(period.startTime) <= kickoff)) return null

  // Average temperature; the worst hour for wind and rain or snow.
  const winds = hours.map(period => windMph(period.windSpeed)).filter((wind): wind is number => wind !== null)
  const chance = (period: (typeof hours)[number]) => period.probabilityOfPrecipitation?.value ?? null
  const wettest = hours.reduce((worst, period) => ((chance(period) ?? -1) > (chance(worst) ?? -1) ? period : worst))
  const updated = hourly.updateTime ?? hourly.generatedAt ?? now.toISOString()
  const text = { summary: wettest.shortForecast || 'No description', source_url: point.forecastHourly }

  // The service caches the hourly page for up to an hour after a new forecast,
  // and some offices round its wind to steps of 5 mph (12.5 becomes 15). Take
  // the numbers from the grid behind it unless that is the older of the two.
  if (grid && Date.parse(grid.updateTime) >= Date.parse(updated)) {
    const times = hours.map(period => Math.max(Date.parse(period.startTime), kickoff))
    const temperatures = readings(grid.temperature, times)
    const wind = highest(readings(grid.windSpeed, times))
    if (temperatures.length === times.length && wind !== null) {
      return {
        ...text,
        temperature_f: average(temperatures),
        wind_mph: wind,
        gust_mph: highest(readings(grid.windGust, times)),
        precipitation_probability: highest(readings(grid.probabilityOfPrecipitation, times)),
        forecast_at: grid.updateTime,
      }
    }
  }
  if (!winds.length) return null
  return {
    ...text,
    temperature_f: average(hours.map(period => (
      period.temperatureUnit === 'C' ? period.temperature * 1.8 + 32 : period.temperature
    ))),
    wind_mph: Math.max(...winds),
    gust_mph: null,
    precipitation_probability: highest(hours.map(chance).filter((value): value is number => value !== null)),
    forecast_at: updated,
  }
}

// Rough box around the 50 states. The service itself refuses the parts of
// Canada and Mexico that fall inside it (404).
const inUnitedStates = ({ latitude, longitude }: { latitude: number; longitude: number }): boolean =>
  latitude > 18 && latitude < 72 && longitude > -180 && longitude < -66

const cache = new Map<string, { until: number; result: Promise<WeatherResult> }>()

export function clearWeatherCache(): void {
  cache.clear()
}

export async function getWeather(game: WeekGame, now: Date): Promise<WeatherResult> {
  const none = (note: string): WeatherResult => ({ weather: null, note })
  const { venue } = game
  const { status } = game.game
  const kickoff = Date.parse(game.game.kickoff)

  if (venue?.roof === 'enclosed') return none(NOTES.indoors)
  if (status === 'final') return none(NOTES.over)
  if (status === 'postponed' || status === 'canceled') return none(NOTES.off)
  if (status === 'live') return none(NOTES.started)
  if (!venue) return none(NOTES.noVenue)
  if (!inUnitedStates(venue)) return none(NOTES.abroad)
  if (game.kickoff_tbd) return none(NOTES.tbd)
  if (now.getTime() >= kickoff) return none(NOTES.started)
  if (kickoff - now.getTime() > HORIZON_DAYS * 24 * HOUR_MS) return none(NOTES.tooFar)

  const key = `${game.game.game_id}|${game.game.kickoff}|${venue.latitude},${venue.longitude}`
  const known = cache.get(key)
  if (known && known.until > now.getTime()) return known.result
  for (const [old, entry] of cache) if (entry.until <= now.getTime()) cache.delete(old)

  const entry = { until: now.getTime() + KEEP_MS, result: Promise.resolve(none(NOTES.failed)) }
  entry.result = forecast(venue, kickoff, now).then(
    weather => {
      if (weather) return { weather, note: venue.roof === 'retractable' ? NOTES.roofMayClose : null }
      entry.until = now.getTime() + KEEP_FAILURE_MS
      return none(NOTES.notCovered)
    },
    (error: unknown) => {
      if (error instanceof NotCovered) return none(NOTES.abroad)
      entry.until = now.getTime() + KEEP_FAILURE_MS
      console.warn(`Weather for ${game.game.game_id}: ${error instanceof Error ? error.message : String(error)}`)
      return none(NOTES.failed)
    },
  )
  cache.set(key, entry)
  return entry.result
}
